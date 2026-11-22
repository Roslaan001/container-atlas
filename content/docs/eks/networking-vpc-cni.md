---
title: "EKS networking: VPC CNI and Pod IP allocation"
description: How the AWS VPC CNI assigns VPC IP addresses to Kubernetes pods, ENI capacity constraints per instance family, why IP exhaustion occurs, prefix delegation, and how to troubleshoot failed pod sandboxes.
sidebar:
  order: 5
  label: "Networking and Pod IP allocation"
atlas:
  type: lesson
  status: locally-tested
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-22
  level: intermediate
  environment: local
  services: [EKS]
  tested_with:
    - Amazon EKS 1.37, AWS VPC CNI v1.23.3
    - AWS CLI 2.41.2, kubectl 1.37.0
  competencies:
    - eks.networking.pod-ips
  references:
    - title: Amazon EKS User Guide — Amazon VPC CNI plugin
      url: https://docs.aws.amazon.com/eks/latest/userguide/pod-networking.html
    - title: Amazon EKS Best Practices Guide — VPC CNI and IP Management
      url: https://docs.aws.amazon.com/eks/latest/best-practices/vpc-cni.html
    - title: Amazon EC2 User Guide — Elastic Network Interfaces and IP limits per instance type
      url: https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/using-eni.html
    - title: Amazon EKS User Guide — Assign IP addresses to Pods with prefix delegation
      url: https://docs.aws.amazon.com/eks/latest/userguide/cni-increase-ip-addresses.html
  known_limitations:
    - Calculations and CNI parameters apply directly to AWS VPC CNI in standard and managed EKS clusters. In EKS Auto Mode, pod IP assignment and networking are handled directly by AWS node management without deploying the aws-node DaemonSet to kube-system.
---

In standard Kubernetes, pods live in an isolated overlay network (such as Calico or Flannel using VXLAN or Geneve tunnels). Inside an overlay, a pod gets an IP from a private, non-routable range like `10.244.0.0/16`. When that pod speaks to an AWS database or external service, the EC2 host node intercepts the packet and translates the source IP using **Source NAT (SNAT)**.

Amazon EKS takes a radically different approach: **every Pod gets a real, first-class private IP address directly from your AWS VPC subnet**.

```text
Overlay CNI (e.g. Flannel / Calico):
[ Pod (10.244.1.5) ] ──(overlay tunnel)──► [ Node (10.0.1.25) ] ──(SNAT)──► [ RDS / Internet ]
                                                ▲
                                                Only the Node IP is visible in the VPC

Amazon VPC CNI (EKS):
[ Pod (10.0.1.67)  ] ─────────────────────────────────────────────────────► [ RDS / Internet ]
[ Pod (10.0.1.68)  ] ─────────────────────────────────────────────────────►
                                                ▲
                                                Every Pod has its own real VPC IP address
```

This design gives EKS significant advantages:
1. **Zero Overlay Overhead**: Packets do not require VXLAN encapsulation or CPU-heavy decapsulation.
2. **Direct VPC Visibility**: Pod IPs appear in VPC Flow Logs, routing tables, and security group audit trails.
3. **Direct Cloud Load Balancing**: AWS Application Load Balancers (ALB) and Network Load Balancers (NLB) can route directly to the Pod's private IP without hopping through node-level NodePorts.

However, this architecture introduces a critical infrastructure constraint that every container engineer on AWS must understand: **Pod IP exhaustion**.

---

## 1. How the VPC CNI Works Under the Hood

On an EKS cluster, pod networking is managed by the **AWS VPC CNI plugin** (`amazon-vpc-cni-k8s`), deployed as the `aws-node` DaemonSet in `kube-system`.

The CNI consists of two main programs:
1. **The CNI Binary**: Invoked by the `kubelet` whenever a Pod is created or deleted on a node. It attaches a virtual ethernet pair (`veth`) to the Pod's network namespace and configures host routing.
2. **`ipamd` (IP Address Management Daemon)**: Runs continuously as a daemon on each worker node. It communicates with the Amazon EC2 API to attach Elastic Network Interfaces (ENIs) to the node and assign secondary private IPv4 addresses to those ENIs.

### The ENI and Secondary IP Mechanism

Each EC2 worker node launches with a **primary ENI** (`eth0`), which has a primary private IP address assigned to the host operating system.

When pods are scheduled on that node:
1. `ipamd` queries its pool of allocated IP addresses. If an unused secondary IP exists on `eth0`, it assigns it to the new Pod.
2. If `eth0` has reached its maximum secondary IP limit, `ipamd` makes an EC2 API call (`ec2:AttachNetworkInterface`) to attach a **secondary ENI** (`eth1`) to the EC2 instance in the same subnet.
3. `ipamd` then calls `ec2:AssignPrivateIpAddresses` to allocate a batch of private IPs to `eth1`.
4. The Pod is wired to `eth1` via a `veth` pair and host routing table rules.

---

## 2. Node Capacity Limits: ENIs and IPs per Instance Family

An EC2 instance cannot attach an infinite number of ENIs, nor can an ENI hold an infinite number of secondary IPs. **The hardware architecture of each EC2 instance type sets a strict physical ceiling on the number of pods that can run on that node.**

AWS defines two fixed numbers for every instance type:
- **Maximum ENIs**: The maximum network interfaces that can be attached to the instance.
- **Maximum IPv4 addresses per ENI**: The total number of private IPs (1 primary + secondary IPs) each ENI can hold.

### The Maximum Pod Formula (Standard Mode)

Without prefix delegation, the maximum number of pods an EC2 node can physically support is:

$$\text{Max Pods} = (\text{Max ENIs} \times (\text{IPs per ENI} - 1)) + 2$$

*Why subtract 1?* The primary IP of every ENI is reserved for the interface itself.
*Why add 2?* Kubernetes allows two pods that use `hostNetwork: true` (such as `aws-node` and `kube-proxy`) without consuming secondary pod IPs.

### Capacity by Instance Type

| Instance Type | vCPU / RAM | Max ENIs | IPv4 Addresses per ENI | Maximum Pods (Default CNI) | Maximum Pods (Prefix Delegation) |
|---|---|---|---|---|---|
| `t3.small` | 2 vCPU / 2 GB | 3 | 4 | **11** | **110** (capped by kubelet) |
| `t3.medium` | 2 vCPU / 4 GB | 3 | 6 | **17** | **110** |
| `m5.large` | 2 vCPU / 8 GB | 3 | 10 | **29** | **110** |
| `c6a.xlarge` | 4 vCPU / 8 GB | 4 | 15 | **58** | **110** |
| `m6i.4xlarge` | 16 vCPU / 64 GB | 8 | 30 | **234** | **110** (or custom `--max-pods=250`) |

> [!WARNING]
> Notice the operational implication: If you run small, compute-optimized instances like `t3.medium`, your node is physically capped at **17 pods**, even if your pods only use 50m CPU and 64Mi RAM! You will run out of pod capacity due to ENI limits long before CPU or memory is exhausted.

---

## 3. The Anatomy of Pod IP Exhaustion

IP exhaustion is not a single issue; it manifests in three distinct ways across different layers of the infrastructure:

```text
┌────────────────────────────────────────────────────────────────────────┐
│ 1. Subnet CIDR Exhaustion (VPC Layer)                                  │
│    The VPC subnet (e.g. /24) has zero free IPv4 addresses left.       │
│    New nodes cannot launch, and existing nodes cannot attach ENIs.     │
└──────────────────────────────────┬─────────────────────────────────────┘
                                   │
┌──────────────────────────────────▼─────────────────────────────────────┐
│ 2. Node ENI Capacity Exhaustion (EC2 Instance Layer)                   │
│    The subnet has free IPs, but this specific EC2 node has reached its │
│    maximum physical ENIs and secondary IP slots.                       │
└──────────────────────────────────┬─────────────────────────────────────┘
                                   │
┌──────────────────────────────────▼─────────────────────────────────────┐
│ 3. VPC CNI Warm Target Hoarding (CNI Daemon Layer)                     │
│    ipamd pre-allocates and holds batches of unused IPs on idle ENIs.   │
│    50 nodes might hoard 750 free IPs, starving other cluster resources. │
└────────────────────────────────────────────────────────────────────────┘
```

### 1. Subnet CIDR Exhaustion
When designing VPC subnets for EKS, teams often underestimate the address space required.
- In a `/24` subnet, there are $2^{32 - 24} = 256$ theoretical addresses.
- AWS always reserves **5 IP addresses** in every subnet (Network address, VPC router, DNS resolver, future AWS use, Broadcast).
- That leaves only **251 usable IP addresses**.
- If you run ten `m5.large` nodes, each node can attach 3 ENIs with 10 IPs each = 30 IPs. Ten nodes will claim up to **300 IP addresses**.
- The subnet will completely exhaust its IP address space, even though you might only have 60 pods running!

### 2. VPC CNI Warm Target Hoarding
To ensure pods can start quickly without waiting for slow EC2 API calls, the VPC CNI uses "warm targets":
- `WARM_ENI_TARGET` (default: 1): `ipamd` always keeps at least one full extra ENI attached with all its secondary IPs pre-allocated.
- If you have an `m5.large` running only 1 pod on `eth0`, `ipamd` will attach `eth1` and pre-allocate 10 IPs on it just in case!
- In a cluster with 40 worker nodes, the CNI could hoard 400 unused VPC IP addresses.

---

## 4. How to Recognize and Troubleshoot IP Exhaustion

When an EKS cluster runs out of IP addresses, pods will fail to start.

### Symptoms in Kubernetes

Pods remain stuck in `Pending` or oscillate between `ContainerCreating` and `Failed`:

```bash
kubectl get pods -A | grep -E 'Pending|ContainerCreating'
```

Running `kubectl describe pod <pod-name>` reveals CNI sandbox failures in the `Events:` section:

```text
Events:
  Type     Reason                  Age                From               Message
  ----     ------                  ----               ----               -------
  Normal   Scheduled               3m                 default-scheduler  Successfully assigned default/api-7bf48 to ip-10-0-1-42.eu-west-2.compute.internal
  Warning  FailedCreatePodSandBox  45s (x12 over 3m)  kubelet            Failed to create pod sandbox: rpc error: code = Unknown desc = failed to setup network for sandbox: plugin type="aws-cni" failed (add): add cmd: failed to assign an IP address to container: no IP addresses available in subnet
```

If the node's ENI capacity is exhausted:
```text
failed to allocate network: failed to attach network interface: PrivateIpAddressLimitExceeded: Number of private addresses will exceed limit.
```

### Diagnostic Commands

#### 1. Check Subnet Free IP Count via AWS CLI
Determine if the underlying VPC subnet has available IP addresses:

```bash
aws ec2 describe-subnets \
  --filters Name=tag:Name,Values="*eks*" \
  --query 'Subnets[].[SubnetId,CidrBlock,AvailableIpAddressCount,AvailabilityZone]' \
  --output table
```

If `AvailableIpAddressCount` is `0` or single digits, your subnet is exhausted.

#### 2. Check Node Pod Density vs Physical Limits
Inspect how many pods are allocated to a node:

```bash
kubectl get node <node-name> -o jsonpath='{"Allocatable pods: "}{.status.allocatable.pods}{"\n"}'
kubectl get pods --all-namespaces --field-selector spec.nodeName=<node-name> --no-headers | wc -l
```

#### 3. Inspect CNI IPAMD Logs on the Worker Node
If you have access to the node or run a debug daemon:

```bash
# Inside the node or via aws-node pod logs:
kubectl logs -n kube-system daemonset/aws-node -c aws-eks-nodeagent
```

Look for errors containing `InsufficientFreeAddressesInSubnet` or `AddressLimitExceeded`.

---

## 5. Prefix Delegation (`ENABLE_PREFIX_DELEGATION=true`)

In VPC CNI version 1.9.0 and later, AWS introduced **Prefix Delegation**:
- Instead of allocating individual secondary `/32` IPv4 addresses, `ipamd` calls the EC2 API to allocate **`/28` IPv4 prefixes** (contiguous blocks of 16 IP addresses).
- Each slot on an ENI that previously held 1 IP address now holds an entire `/28` prefix (16 IP addresses).

### How Prefix Delegation Changes Capacity

On a `t3.medium`:
- Without Prefix Delegation: 3 ENIs $\times$ (6 IPs - 1) + 2 = **17 pods**.
- With Prefix Delegation: The node can easily host **110 pods** (the Kubernetes default node ceiling) with just 1 or 2 ENIs!

### Enabling Prefix Delegation

Prefix delegation is enabled by setting an environment variable on the `aws-node` DaemonSet:

```bash
kubectl set env daemonset aws-node -n kube-system ENABLE_PREFIX_DELEGATION=true
```

You should also set warm prefix targets so `ipamd` doesn't hoard excessive `/28` blocks:

```bash
kubectl set env daemonset aws-node -n kube-system WARM_PREFIX_TARGET=1
```

> [!CAUTION]
> **The Subnet Fragmentation Trap**: Prefix delegation requires a *contiguous* block of 16 IP addresses on a `/28` boundary (e.g. `10.0.1.0/28`, `10.0.1.16/28`). If your subnet is old and heavily fragmented with single scattered EC2 instances or RDS endpoints, EC2 API calls for `/28` prefixes may fail with `InsufficientFreeAddressesInSubnet` even if the subnet reports 40 free addresses! For prefix delegation, create dedicated, clean subnets.

---

## 6. Remediation Strategies and Architecture Tradeoffs

When planning or fixing an EKS network architecture, consider these four strategies:

```text
┌────────────────────────────────────────────────────────────────────────┐
│ Strategy 1: Tune CNI Warm Targets                                      │
│ Pro: Zero downtime, zero infrastructure changes.                       │
│ Con: Only reclaims hoarded IPs; does not increase subnet size.         │
├────────────────────────────────────────────────────────────────────────┤
│ Strategy 2: Enable Prefix Delegation                                  │
│ Pro: Increases pod density per node by up to 10x.                      │
│ Con: Requires contiguous /28 blocks; subject to fragmentation.         │
├────────────────────────────────────────────────────────────────────────┤
│ Strategy 3: Custom Networking (Secondary VPC CIDR)                     │
│ Pro: Leaves node in corporate VPC; moves pods to 100.64.0.0/10 CGNAT. │
│ Con: Requires ENI trunking, ENIConfig CRDs, and extra routing hops.   │
├────────────────────────────────────────────────────────────────────────┤
│ Strategy 4: IPv6 EKS Clusters                                          │
│ Pro: Virtually unlimited addresses (/80 per node); free pod egress.   │
│ Con: Requires IPv6-capable VPC and edge infrastructure.                │
└────────────────────────────────────────────────────────────────────────┘
```

### Strategy 1: Tune Warm Targets
Stop `ipamd` from hoarding entire ENIs by switching from `WARM_ENI_TARGET` to `WARM_IP_TARGET`:

```bash
# Don't allocate a full second ENI; keep only 5 individual spare IPs warm
kubectl set env daemonset aws-node -n kube-system WARM_IP_TARGET=5
kubectl set env daemonset aws-node -n kube-system MINIMUM_IP_TARGET=10
kubectl set env daemonset aws-node -n kube-system WARM_ENI_TARGET=0
```

### Strategy 3: Custom Networking (Secondary VPC CIDR)
If your primary VPC CIDR (e.g. `10.0.0.0/16`) has no free space, AWS allows you to associate a secondary non-routable CIDR block—such as **Carrier-Grade NAT (`100.64.0.0/10`)**—with your VPC.

With **Custom Networking** (`AWS_VPC_K8S_CNI_CUSTOM_NETWORK_CFG=true`):
- Worker node primary ENIs stay in the primary private subnet (`10.0.1.0/24`).
- Pod secondary ENIs are placed in subnets cut from the secondary CIDR (`100.64.0.0/16`).
- Pods have millions of available IPs without consuming corporate RFC 1918 addresses.

### Strategy 4: IPv6 Clusters
On an IPv6 EKS cluster:
- Each node receives an entire `/80` IPv6 prefix from the VPC's `/56` CIDR.
- A single `/80` contains $2^{48}$ addresses—IP exhaustion is mathematically impossible.
- Pods communicate outbound to the internet via an **Egress-Only Internet Gateway**, completely eliminating the need (and cost!) for AWS NAT Gateways.

---

## 7. EKS Auto Mode Differences

In **EKS Auto Mode**, AWS completely changes how pod networking is provisioned:

1. **No `aws-node` DaemonSet**: As proven in our AWS verification experiments, `kubectl get ds -n kube-system` shows no `aws-node` DaemonSet on Auto Mode clusters.
2. **Hypervisor-Managed IP Allocation**: The underlying Karpenter node infrastructure and AWS hypervisor assign networking interfaces and IP addresses directly to nodes as pods are provisioned.
3. **No Warm Target Tuning Required**: AWS dynamically manages IP allocations behind the scenes.
4. **Subnet Sizing Still Matters**: Auto Mode does NOT eliminate subnet CIDR exhaustion! If your VPC subnet has 0 available IPs, Auto Mode nodes cannot attach interfaces, and node provisioning will fail with `UnauthorizedNodeRole` or `NodePoolValidationFailed`.

---

## 8. Practical Exercise: Inspecting CNI Allocation

Run these commands against any active EKS cluster:

### Step 1: Inspect the AWS VPC CNI DaemonSet

```bash
kubectl get daemonset aws-node -n kube-system -o yaml | grep -A 10 "name: aws-node"
```

Check the active environment variables governing IP allocation:

```bash
kubectl get daemonset aws-node -n kube-system -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"="}{.value}{"\n"}{end}' | grep -E 'WARM|PREFIX|DELEGATION|CUSTOM'
```

### Step 2: Correlate Pod IPs with Node Subnets

Inspect the IP address assigned to a running pod:

```bash
kubectl get pods -o wide -n default
```

Verify that the Pod IP belongs to the CIDR block of the node's subnet:

```bash
NODE_NAME=$(kubectl get pods -n default -o jsonpath='{.items[0].spec.nodeName}')
aws ec2 describe-instances --filters Name=private-dns-name,Values=$NODE_NAME \
  --query 'Reservations[0].Instances[0].[InstanceId,SubnetId,PrivateIpAddress]' --output table
```

### Step 3: Check Attached Secondary IPs on the Node

Query the EC2 API to see the secondary IP addresses `ipamd` has attached to the node:

```bash
INSTANCE_ID=$(aws ec2 describe-instances --filters Name=private-dns-name,Values=$NODE_NAME --query 'Reservations[0].Instances[0].InstanceId' --output text)
aws ec2 describe-network-interfaces --filters Name=attachment.instance-id,Values=$INSTANCE_ID \
  --query 'NetworkInterfaces[].[NetworkInterfaceId,Attachment.DeviceIndex,PrivateIpAddresses[].[PrivateIpAddress,Primary]]' --output json
```

Notice the primary private IP (where `Primary: true`) and the list of secondary IPs allocated for your pods.

---

## Check Yourself

<details>
<summary>1. A cluster with 20 worker nodes has 60 total pods running. The subnet has a /24 CIDR (251 usable IPs). Why are new pods failing with "no IP addresses available in subnet"?</summary>

The VPC CNI's default warm target settings (`WARM_ENI_TARGET=1`) cause each of the 20 nodes to pre-allocate an extra ENI and hoard all its secondary IP addresses. If each node attaches 2 ENIs with 10 IPs each, the 20 nodes consume $20 \times 20 = 400$ IP addresses, exceeding the subnet's 251 usable IPs! The subnet is exhausted by idle, pre-allocated IPs held in reserve by `ipamd`.

</details>

<details>
<summary>2. What is the difference between enabling Prefix Delegation and using a larger EC2 instance type?</summary>

A larger instance type increases both compute capacity and maximum ENI/IP slots, but costs significantly more money per hour. **Prefix Delegation** allows smaller, cheaper instances (like `t3.medium` or `c6a.large`) to host up to the default 110 pods per node by assigning blocks of 16 IPs (`/28` prefixes) per ENI slot instead of single `/32` IPs, solving the density bottleneck without paying for unneeded CPU/RAM.

</details>

<details>
<summary>3. Can a pod running on an EKS cluster communicate directly with an Amazon RDS database in the same VPC without a NAT gateway?</summary>

**Yes.** Because the AWS VPC CNI assigns real, routable VPC private IP addresses directly to each Pod, traffic from a Pod to an RDS database in the same VPC flows over internal AWS routing without requiring Source NAT (SNAT) or a NAT Gateway. You can even allow the pod traffic directly in the RDS security group!

</details>

---

## Related

- [Kubernetes workloads: Pods, Deployments and Services](/eks/workloads/): foundational primitives running on top of the VPC network.
- [EKS load balancing: Services, Ingress, ALB and NLB](/eks/load-balancing/): how load balancers use IP target mode to route directly to Pod VPC IPs.
- [Expose only the load balancer, and connect services by security group](/networking/exposure-and-security-groups/): network isolation best practices.
- [What EKS Auto Mode runs for you](/eks/auto-mode-components/): how Auto Mode eliminates the need to manage CNI DaemonSets.
