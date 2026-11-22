---
title: "Configuring compute in EKS Auto Mode: NodePools and NodeClasses"
description: How to declare, configure, and operate compute in EKS Auto Mode using Karpenter NodePools and AWS NodeClasses. Instance selection, Spot vs On-Demand capacity, CPU/memory limits, disruption and consolidation policies, custom node IAM roles with access entries, and troubleshooting.
sidebar:
  order: 10
  label: "NodePools and NodeClasses"
atlas:
  type: lesson
  status: locally-tested
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-22
  level: intermediate
  environment: local
  services: [EKS]
  tested_with:
    - Amazon EKS 1.37, EKS Auto Mode
    - kubectl 1.37.0, AWS CLI 2.41.2
  competencies:
    - eks.auto-mode.nodepools
    - eks.scheduling.node-architecture
  references:
    - title: Amazon EKS User Guide — Create a Node Pool for EKS Auto Mode
      url: https://docs.aws.amazon.com/eks/latest/userguide/create-node-pool.html
    - title: Amazon EKS User Guide — Create a Node Class for Amazon EKS
      url: https://docs.aws.amazon.com/eks/latest/userguide/create-node-class.html
    - title: Amazon EKS User Guide — Creating Access Entries for Auto Mode Node Roles
      url: https://docs.aws.amazon.com/eks/latest/userguide/creating-access-entries.html
    - title: Karpenter Documentation — Concepts
      url: https://karpenter.sh/docs/concepts/
  known_limitations:
    - EKS Auto Mode uses the Karpenter v1 API (`karpenter.sh/v1`) for NodePools, paired with the AWS provider `NodeClass` (`eks.amazonaws.com/v1`). It does not use the open-source Karpenter `EC2NodeClass` (`karpenter.k8s.aws/v1`) or Managed Node Groups (MNGs).
---

In traditional Amazon EKS clusters, provisioning compute required managing **EC2 Auto Scaling Groups (ASGs)** and **Managed Node Groups (MNGs)**. When traffic spiked or new pods were scheduled, Cluster Autoscaler had to resize ASGs, wait for EC2 launch events, execute bootstrap scripts, and join instances to the cluster—a process that took 5 to 10 minutes and often resulted in wasted capacity due to rigid instance family boundaries.

In **EKS Auto Mode**, AWS replaces static node groups with automated, just-in-time compute provisioning powered by **Karpenter**. Instead of managing underlying EC2 infrastructure, you declare **what your workloads need** through two Kubernetes custom resources: **NodePools** and **NodeClasses**.

```text
Workload Layer:
  ┌────────────────────────────────────────────────────────┐
  │ Pending Pod (needs 4 vCPU, arm64, spot capacity)       │
  └───────────────────────────┬────────────────────────────┘
                              │ evaluated by
                              ▼
Node Provisioning Layer:
  ┌────────────────────────────────────────────────────────┐
  │ NodePool (karpenter.sh/v1)                             │
  │ ├─ Constraints: instance-family, arch, capacity-type   │
  │ ├─ Resource Limits: max 100 vCPU                       │
  │ └─ Disruption: consolidationPolicy: WhenUnderutilized  │
  └───────────────────────────┬────────────────────────────┘
                              │ references
                              ▼
AWS Infrastructure Binding Layer:
  ┌────────────────────────────────────────────────────────┐
  │ NodeClass (eks.amazonaws.com/v1)                       │
  │ ├─ Subnets and Security Groups                         │
  │ ├─ Node IAM Role & EKS Access Entry                    │
  │ └─ Ephemeral Storage (EBS root volume size, IOPS)      │
  └───────────────────────────┬────────────────────────────┘
                              │ calls EC2 Fleet API
                              ▼
AWS Infrastructure Layer:
  ┌────────────────────────────────────────────────────────┐
  │ EC2 Instance: m7g.xlarge (boots and ready in <40s)     │
  └────────────────────────────────────────────────────────┘
```

---

## 1. The Separation of Concerns: NodePool vs. NodeClass

To configure compute effectively in EKS Auto Mode, you must understand the clear division of responsibility between the two resources:

| Resource | API Group & Kind | Who Owns It | What It Controls |
|---|---|---|---|
| **`NodePool`** | `karpenter.sh/v1`<br>`NodePool` | Application / Platform Teams | **Workload scheduling and lifecycle**: Which pods can run on these nodes, allowable instance families, architectures (ARM64 vs x86), capacity type (Spot vs On-Demand), spending limits, and node consolidation/disruption rules. |
| **`NodeClass`** | `eks.amazonaws.com/v1`<br>`NodeClass` | Platform / Infrastructure Teams | **AWS infrastructure binding**: VPC subnet selection, security groups, the node IAM role, tags applied to EC2 instances, and ephemeral storage (root EBS volume size, IOPS, and throughput). |

A single `NodeClass` can back multiple `NodePools`. For example, a platform team might define one standard `NodeClass` with company VPC and security settings, while different development teams create distinct `NodePools` for batch jobs, general APIs, and machine learning workloads.

---

## 2. Declaring Workload Requirements in a NodePool

A `NodePool` matches pending pods to EC2 instance types using **requirements**. Each requirement defines a key, an operator (`In`, `NotIn`, `Exists`, `DoesNotExist`), and allowable values.

### Supported NodePool Labels in EKS Auto Mode

EKS Auto Mode uses well-defined labels. It is critical to recognize that **Auto Mode does not use the open-source `karpenter.k8s.aws/*` label domain**:

| Label Key | Example Values | Purpose |
|---|---|---|
| `eks.amazonaws.com/instance-family` | `[c6a, c7a, m7g, r7g]` | Restricts instances to specific EC2 families. |
| `karpenter.sh/capacity-type` | `[spot]`, `[on-demand]` | Selects EC2 Spot or On-Demand instances. |
| `kubernetes.io/arch` | `[arm64]`, `[amd64]` | Selects CPU architecture (AWS Graviton vs Intel/AMD). |
| `karpenter.k8s.aws/instance-size` | `[large, xlarge, 2xlarge]` | Restricts instance sizes to prevent excessively small or huge nodes. |
| `topology.kubernetes.io/zone` | `[eu-west-2a, eu-west-2b]` | Constrains instances to specific Availability Zones. |

> [!CAUTION]
> **API Trap**: In open-source Karpenter, instance families are declared with `karpenter.k8s.aws/instance-family`. In **EKS Auto Mode**, using this label causes the NodePool to fail validation with `NodePoolValidationFailed: using label karpenter.k8s.aws/instance-family is not allowed`. Always use **`eks.amazonaws.com/instance-family`**!

### Example: A Spot-Optimized Graviton NodePool

The following manifest defines a cost-effective NodePool for background processing using AWS Graviton Spot instances:

```yaml
apiVersion: karpenter.sh/v1
kind: NodePool
metadata:
  name: batch-spot
spec:
  template:
    spec:
      nodeClassRef:
        group: eks.amazonaws.com
        kind: NodeClass
        name: default
      requirements:
        - key: kubernetes.io/arch
          operator: In
          values: ["arm64"]
        - key: karpenter.sh/capacity-type
          operator: In
          values: ["spot"]
        - key: eks.amazonaws.com/instance-family
          operator: In
          values: ["c7g", "m7g", "r7g"]
  limits:
    cpu: "200"
    memory: 800Gi
  disruption:
    consolidationPolicy: WhenUnderutilized
    consolidateAfter: 30s
    budgets:
      - nodes: "20%"
```

---

## 3. Financial Guardrails and Node Disruption

### Setting Resource Limits
Without limits, a rogue deployment requesting 1,000 replicas could prompt Karpenter to provision hundreds of expensive EC2 instances, draining your cloud budget.

Always configure `spec.limits` on every NodePool:
```yaml
spec:
  limits:
    cpu: "100"      # Maximum aggregate vCPUs across all nodes in this pool
    memory: 400Gi   # Maximum aggregate memory
```
When a limit is reached, Auto Mode stops launching new EC2 instances for that pool, and any further pods remain safely in `Pending` status until capacity frees up.

### Consolidation and Node Expiry
Auto Mode continuously watches for idle or underutilized compute and consolidates workloads to minimize cost:

- **`consolidationPolicy: WhenUnderutilized`**: Karpenter continuously computes whether pods on several nodes can be packed onto fewer or smaller instances, terminating redundant EC2 nodes.
- **`consolidationPolicy: WhenEmpty`**: Karpenter only terminates a node if all workloads have vacated and the node has been completely empty for the duration of `consolidateAfter` (e.g. `30s`).
- **`budgets`**: Controls how many nodes can be disrupted at the same time. Setting `nodes: "10%"` ensures that no more than 10% of the pool's nodes are drained concurrently, preserving application stability.

---

## 4. Workload Isolation with Taints and Tolerations

To dedicate a NodePool exclusively to specific workloads (such as machine learning inference or PCI-compliant processing), add **taints** to the NodePool template:

```yaml
apiVersion: karpenter.sh/v1
kind: NodePool
metadata:
  name: ml-inference
spec:
  template:
    spec:
      nodeClassRef:
        group: eks.amazonaws.com
        kind: NodeClass
        name: default
      taints:
        - key: workload
          value: ml-inference
          effect: NoSchedule
      requirements:
        - key: eks.amazonaws.com/instance-family
          operator: In
          values: ["g5", "g6"]
```

Standard pods will never be scheduled onto these expensive GPU nodes. Only pods with the corresponding **toleration** will schedule onto them:

```yaml
spec:
  tolerations:
    - key: "workload"
      operator: "Equal"
      value: "ml-inference"
      effect: "NoSchedule"
```

---

## 5. Custom NodeClasses and the IAM Access Entry Requirement

When you create an EKS Auto Mode cluster, AWS provides a pre-configured NodeClass named `default`. It automatically references the default cluster node IAM role (`AmazonEKSAutoNodePolicy`) and default VPC subnets.

However, security compliance often requires dedicated node IAM roles or custom security groups for sensitive workloads.

### Declaring a Custom NodeClass
```yaml
apiVersion: eks.amazonaws.com/v1
kind: NodeClass
metadata:
  name: secure-compute
spec:
  role: secure-node-role
  ephemeralStorage:
    size: 100Gi
    iops: 3000
    throughput: 125
  networkPolicy: DefaultAllow
```

### The Critical IAM Access Entry Requirement
Creating the IAM role with `AmazonEKSAutoNodePolicy` is **not enough**. If you apply the NodeClass above without registering the role with EKS, the NodeClass will fail validation with:

```text
InstanceProfileReady=False UnauthorizedNodeRole Role secure-node-role is unauthorized to join nodes to the cluster
```

Before Auto Mode will launch any EC2 instances with a custom role, you must grant the role an **EKS Access Entry** with type `EC2`:

```bash
# 1. Create the EC2 access entry for the custom node role
aws eks create-access-entry \
  --cluster-name my-cluster \
  --principal-arn arn:aws:iam::111122223333:role/secure-node-role \
  --type EC2

# 2. Associate the AmazonEKSAutoNodePolicy at cluster scope
aws eks associate-access-policy \
  --cluster-name my-cluster \
  --principal-arn arn:aws:iam::111122223333:role/secure-node-role \
  --policy-arn arn:aws:eks::aws:cluster-access-policy/AmazonEKSAutoNodePolicy \
  --access-scope type=cluster
```

Once the access entry is associated, the NodeClass condition `InstanceProfileReady` transitions to `True`, and nodes begin launching.

---

## 6. Comparison: Node Groups vs. Open-Source Karpenter vs. EKS Auto Mode

| Dimension | EKS Managed Node Groups (MNG) | Self-Managed Karpenter | EKS Auto Mode |
|---|---|---|---|
| **Underlying Mechanism** | EC2 Auto Scaling Groups (ASGs) | Direct EC2 Fleet API calls | Direct EC2 Fleet API calls |
| **Scaling Delay** | 5 to 10 minutes | 30 to 60 seconds | 30 to 45 seconds |
| **Node Configuration CRDs** | Launch Templates (AWS EC2) | `NodePool` + `EC2NodeClass` (`karpenter.k8s.aws/v1`) | `NodePool` (`karpenter.sh/v1`) + `NodeClass` (`eks.amazonaws.com/v1`) |
| **Controller Hosting** | AWS Control Plane | In-cluster Pods in `karpenter` namespace | Fully managed outside the cluster by AWS |
| **Node OS & Updates** | Manual AMI updates / Node replacement | AMI selectors / Drift detection | Automatic node OS patches and drift management |
| **Node Joining Permission** | `aws-auth` ConfigMap or Access Entries | Access Entries (`type: EC2`) | Access Entries (`type: EC2`) |

---

## 7. Troubleshooting and Status Condition Matrix

When pods fail to schedule on a NodePool, do not examine the pod events alone—they will simply repeat `FailedScheduling: incompatible requirements`. Instead, inspect the status conditions of the NodePool and NodeClass:

```bash
# Inspect NodePool conditions
kubectl get nodepool <name> -o jsonpath='{range .status.conditions[*]}{.type}={.status} {.reason} {.message}{"\n"}{end}'

# Inspect NodeClass conditions
kubectl get nodeclass <name> -o jsonpath='{range .status.conditions[*]}{.type}={.status} {.reason} {.message}{"\n"}{end}'
```

### Common Failure Modes

| Condition Failure | Root Cause | Resolution |
|---|---|---|
| `ValidationSucceeded=False`<br>`reason: NodePoolValidationFailed` | Using prohibited label keys such as `karpenter.k8s.aws/*`. | Replace with `eks.amazonaws.com/*` (e.g. `eks.amazonaws.com/instance-family`). |
| `NodeClassReady=False`<br>`reason: NodeClassNotFound` | The `nodeClassRef.name` points to a NodeClass that does not exist. | Create the missing NodeClass or point to `default`. |
| `InstanceProfileReady=False`<br>`reason: UnauthorizedNodeRole` | The custom node IAM role lacks an EKS Access Entry of type `EC2`. | Run `aws eks create-access-entry --type EC2` and associate `AmazonEKSAutoNodePolicy`. |
| `Ready=True`, but Pods stay `Pending` | NodePool limits reached (`spec.limits`), pod toleration missing for a pool taint, or AZ subnet capacity exhausted. | Check `kubectl describe nodepool <name>` limits and pod `nodeSelector`/`tolerations`. |

---

## 8. Practical Exercises

### Exercise: Author a Graviton NodePool and Verify JIT Provisioning

1. Create a file named `graviton-nodepool.yaml`:
   ```yaml
   apiVersion: karpenter.sh/v1
   kind: NodePool
   metadata:
     name: graviton-general
   spec:
     template:
       spec:
         nodeClassRef:
           group: eks.amazonaws.com
           kind: NodeClass
           name: default
         requirements:
           - key: kubernetes.io/arch
             operator: In
             values: ["arm64"]
           - key: karpenter.sh/capacity-type
             operator: In
             values: ["on-demand"]
           - key: eks.amazonaws.com/instance-family
             operator: In
             values: ["m7g", "c7g"]
     limits:
       cpu: "20"
     disruption:
       consolidationPolicy: WhenUnderutilized
       consolidateAfter: 30s
   ```

2. Apply the manifest and verify the pool transitions to `Ready`:
   ```bash
   kubectl apply -f graviton-nodepool.yaml
   kubectl get nodepool graviton-general
   ```

3. Schedule a test pod requesting Graviton architecture:
   ```yaml
   apiVersion: v1
   kind: Pod
   metadata:
     name: test-graviton
   spec:
     nodeSelector:
       kubernetes.io/arch: arm64
       karpenter.sh/nodepool: graviton-general
     containers:
       - name: pause
         image: public.ecr.aws/eks-distro/kubernetes/pause:3.9
         resources:
           requests:
             cpu: "1"
             memory: "1Gi"
   ```

4. Watch Karpenter provision the node in real time:
   ```bash
   kubectl get nodeclaims -w
   ```
   Within 30–45 seconds, a new `m7g.large` or `c7g.large` EC2 instance will boot, join the cluster, and transition `test-graviton` to `Running`.

### Cleanup
```bash
kubectl delete pod test-graviton
kubectl delete nodepool graviton-general
```
Auto Mode detects that the node is empty and consolidates/terminates the underlying EC2 instance automatically within 30 seconds.

---

## Check Yourself

<details>
<summary>1. A platform engineer moves a Karpenter manifest from a self-managed cluster to EKS Auto Mode. The <code>kubectl apply</code> succeeds, but the NodePool status reports <code>ValidationSucceeded=False</code>. What is the most likely error?</summary>

The engineer kept the open-source Karpenter label `karpenter.k8s.aws/instance-family` in the `requirements` block. EKS Auto Mode rejects labels in the `karpenter.k8s.aws/*` domain to prevent conflicts with internal AWS node provisioning logic. The label must be rewritten to `eks.amazonaws.com/instance-family`.

</details>

<details>
<summary>2. Why does a custom NodeClass fail with <code>UnauthorizedNodeRole</code> even if the IAM role has the <code>AmazonEKSAutoNodePolicy</code> attached in the AWS IAM Console?</summary>

In Amazon EKS, assigning an IAM policy in the IAM console does not grant an EC2 instance permission to join the Kubernetes control plane. EKS authentication is controlled by **EKS Access Entries**. Auto Mode requires an access entry of `--type EC2` associated with `arn:aws:eks::aws:cluster-access-policy/AmazonEKSAutoNodePolicy`. Until this access entry exists, Auto Mode refuses to launch instances with that role.

</details>

<details>
<summary>3. An application Deployment has 10 pods running across three EC2 nodes. Traffic decreases and HPA scales the Deployment to 2 pods. What does Karpenter do if the NodePool specifies <code>consolidationPolicy: WhenUnderutilized</code>?</summary>

Karpenter continuously simulates workload packing. When it observes that the remaining 2 pods can fit onto a single node, it cordons and drains the other two underutilized nodes, migrates any surviving pods to the target node, and terminates the empty EC2 instances via the EC2 Fleet API, saving infrastructure costs.

</details>

---

## Related

- [What EKS Auto Mode runs for you](/eks/auto-mode-components/): managed control-plane architecture and add-on responsibilities.
- [Moving to Auto Mode: three NodePools that never get a node](/incidents/auto-mode-no-nodes/): hands-on incident investigation diagnosing missing NodeClasses and access entries.
- [Autoscale EKS Pods with Horizontal Pod Autoscaler](/eks/pod-autoscaling/): coordinating HPA replica scaling with node provisioning.
