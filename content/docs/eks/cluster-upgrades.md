---
title: "Upgrading an Amazon EKS Cluster: Control Plane, Add-ons and Nodes"
description: How to plan and execute Amazon EKS Kubernetes version upgrades. Managing control plane availability, add-on compatibility, node drain disruption, and Extended Support costs.
sidebar:
  order: 11
  label: "Cluster upgrades: control plane & nodes"
atlas:
  type: lesson
  status: locally-tested
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-22
  level: advanced
  environment: local
  services: [EKS]
  tested_with:
    - Amazon EKS 1.36 to 1.37 upgrade lifecycle
    - AWS CLI 2.41.2, kubectl 1.37.0
  competencies:
    - eks.operations.upgrades
  references:
    - title: Amazon EKS User Guide — Updating an Amazon EKS cluster Kubernetes version
      url: https://docs.aws.amazon.com/eks/latest/userguide/update-cluster.html
    - title: Amazon EKS User Guide — Amazon EKS extended support for Kubernetes versions
      url: https://docs.aws.amazon.com/eks/latest/userguide/extended-support-pricing.html
    - title: Kubernetes Documentation — Deprecated API Migration Guide
      url: https://kubernetes.io/docs/reference/using-api/deprecation-guide/
  known_limitations:
    - EKS requires sequential upgrades one minor version at a time (e.g. 1.35 -> 1.36 -> 1.37). You cannot skip minor versions in a single operation.
---

Kubernetes releases a new minor version roughly three times a year. In cloud operations, **cluster upgrades are not an occasional emergency—they are a continuous operational routine**.

Failing to upgrade your EKS clusters carries severe financial and security consequences:
- **Extended Support Surcharge**: Once a Kubernetes version reaches end of Standard Support on EKS (14 months after release), AWS places the cluster into **Extended Support**. In Extended Support, the cluster fee increases sixfold, from **US$0.10 per hour to US$0.60 per hour**—this represents a **500% increase over the original price** (an extra US$0.50/hour, adding ~US$360/month to reach ~US$432/month per cluster just for the control plane!).
- **Security Vulnerabilities**: Outdated versions cease receiving upstream Kubernetes security patches and CVE fixes.

```text
The Three-Stage Upgrade Sequence:

Stage 1: Pre-Upgrade Audit
  ├─ Scan manifests for deprecated APIs (e.g. Pluto, kubent)
  └─ Check EKS add-on version compatibility matrix
              │
              ▼
Stage 2: Control Plane Upgrade (Managed by AWS)
  ├─ aws eks update-cluster-version --name cluster --kubernetes-version 1.37
  └─ AWS updates managed etcd and kube-apiserver instances sequentially (High Availability)
              │
              ▼
Stage 3: Add-Ons and Data Plane (Worker Nodes)
  ├─ Update CoreDNS, VPC CNI, and kube-proxy add-ons
  └─ Rotate Worker Nodes:
       ├── Standard EKS: Cordon and Drain nodes; launch new AMI
       └── EKS Auto Mode: Karpenter automatically rotates nodes during disruption
```

---

## 1. Control Plane Availability vs. Workload Availability

A critical misconception in Kubernetes operations is assuming that a managed control plane upgrade guarantees zero downtime for your applications.

To plan upgrades reliably, you must distinguish between the two layers:

1. **EKS Control Plane Availability**:
   - AWS manages the high availability of your EKS control plane across multiple Availability Zones.
   - During a version upgrade, AWS updates the managed `etcd` cluster and `kube-apiserver` instances sequentially.
   - The Kubernetes API remains reachable, and existing pods continue running undisturbed.
2. **Workload and Data Plane Availability**:
   - **AWS does NOT guarantee zero workload downtime.**
   - Upgrading the worker nodes requires replacing EC2 instances, evicting pods, and rescheduling containers on new AMIs.
   - Application availability during this phase is governed entirely by your cluster capacity, deployment configurations, and application architecture.

> [!WARNING]
> **Control Plane Success ≠ Application Uptime**: Even if AWS completes the control plane upgrade with 100% API availability, poor node draining, single-replica workloads, or unready containers will drop user traffic and cause application outages.

---

## 2. The Three-Stage Upgrade Methodology

Never upgrade an EKS cluster by immediately running the update command. Follow this structured three-stage methodology:

### Stage 1: Pre-Upgrade API Audit

When Kubernetes releases a new minor version, older API versions are permanently removed (for example, when `extensions/v1beta1` Ingress was removed in favor of `networking.k8s.io/v1`).

If you upgrade the control plane while an application manifest or Helm chart is still using a removed API version, **the application can no longer be updated or rolled back**!

1. Audit existing cluster workloads using an open-source scanner like `pluto` or `kubent`:
   ```bash
   # Scan all running manifests for deprecated APIs targeting version 1.37
   pluto detect-helm -t k8s=v1.37.0
   ```
2. Verify that all in-use Helm charts, CRDs, and git manifests have been updated to the latest supported API versions.
3. Check add-on compatibility: check the AWS EKS documentation to ensure your installed add-on versions (VPC CNI, CoreDNS, EBS CSI driver) support the target Kubernetes version.

---

### Stage 2: Upgrading the Control Plane

AWS manages the high availability of your EKS control plane. During an upgrade:
- The control plane consists of at least three API server instances across multiple Availability Zones.
- AWS upgrades them sequentially. The control plane remains highly available and existing running pods continue to execute.

Initiate the upgrade via the AWS CLI:

```bash
aws eks update-cluster-version \
  --name my-cluster \
  --kubernetes-version 1.37
```

Monitor the update status:

```bash
aws eks describe-update \
  --name my-cluster \
  --update-id <update-id> \
  --query 'update.status'
```

Control plane upgrades typically take between 15 and 30 minutes to complete.

---

### Stage 3: Upgrading Add-Ons and Worker Nodes

Once the control plane reports `status: ACTIVE` at version 1.37, you must upgrade the components running on your worker nodes.

#### 1. Upgrade EKS Managed Add-Ons
Always upgrade add-ons in this recommended order:
1. **VPC CNI**
2. **CoreDNS**
3. **kube-proxy**
4. **AWS EBS CSI Driver**

```bash
aws eks update-addon --cluster-name my-cluster --addon-name vpc-cni --addon-version v1.23.3-eksbuild.2
aws eks update-addon --cluster-name my-cluster --addon-name coredns --addon-version v1.14.7-eksbuild.35
aws eks update-addon --cluster-name my-cluster --addon-name kube-proxy --addon-version v1.37.0-eksbuild.39
```

#### 2. Rotate Worker Nodes Gracefully (Standard EKS)
On standard managed node groups, upgrade the node group to the new target AMI:

```bash
aws eks update-nodegroup-version \
  --cluster-name my-cluster \
  --nodegroup-name standard-workers \
  --kubernetes-version 1.37
```

Under the hood, EKS:
1. Launches a new node with the updated 1.37 EKS-optimized AMI.
2. Marks the old node as unschedulable (`kubectl cordon`).
3. Gracefully evicts existing pods (`kubectl drain`).
4. Terminates the old EC2 instance once all pods have migrated.

#### 3. Worker Node Upgrades in EKS Auto Mode
In **EKS Auto Mode**, node upgrades are fully automated:
- Auto Mode continually aligns its managed node pools with the cluster's control plane version.
- Karpenter spins up new nodes with the updated version and uses node drift and disruption budgets to gracefully drain and replace older nodes without manual AMI management!

---

## 3. Operational Factors Influencing Workload Availability

Minimizing workload disruption during node replacement requires engineering resilience into every workload. The following eight factors determine whether your applications survive node rotation:

1. **PodDisruptionBudgets (PDBs)**:
   - A PDB defines the minimum number of healthy replicas that must remain available during voluntary disruptions (`kubectl drain`).
   - *Limitation*: A PDB alone does **not** guarantee zero downtime! If node draining times out, or if spare compute capacity is unavailable in the cluster, `kubectl drain` can hang or fail, stalling the rollout.
2. **Readiness and Liveness Probes**:
   - The load balancer and Kubernetes Service endpoints only route traffic to pods reporting `Ready=True`.
   - If readiness probes have misconfigured paths or fail during container cold startup, replacement pods will fail to accept traffic, resulting in 502/503 errors while old pods are being terminated.
3. **Multiple Replicas**:
   - Single-replica workloads (`replicas: 1`) will **always experience downtime** when their host node is drained. Production workloads require at least 2—ideally 3—replicas.
4. **Pod Anti-Affinity and Topology Spread**:
   - If all replicas of an application land on the same worker node, draining that single node terminates the entire service simultaneously.
   - Use `topologySpreadConstraints` with `topologyKey: kubernetes.io/hostname` and `topology.kubernetes.io/zone` to distribute pods across distinct nodes and Availability Zones.
5. **Deployment Rolling Update Strategies**:
   - Configure `strategy.rollingUpdate.maxSurge: 25%` and `maxUnavailable: 0` to ensure new replacement pods are created and passing readiness checks *before* old pods are evicted.
6. **Cluster Scheduling Capacity (Headroom)**:
   - When a node is drained, evicted pods must immediately find spare CPU and memory on other nodes. If the cluster is running at 98% capacity, pods remain stuck in `Pending` until the cluster autoscaler provisions a new EC2 instance (which can take 2–4 minutes).
7. **Stateful Workloads and Single-AZ EBS Volumes**:
   - Standard Amazon EBS volumes are physically restricted to a single Availability Zone. If a StatefulSet pod in `eu-west-2a` is evicted to a node in `eu-west-2b`, it cannot attach its EBS volume and hangs in `Pending` with `VolumeNodeAffinityConflict`.
8. **Add-on and Version Compatibility**:
   - Updating CoreDNS or VPC CNI during node rotation can trigger transient DNS query drops or ENI IP allocation pauses if replicas are not maintained during the add-on update.

---

## 4. Anatomy of an Upgrade Outage: A Concrete Scenario

Consider a real-world scenario illustrating how an upgrade causes user-facing downtime despite 100% AWS control plane availability:

```text
Time: T+00m  Control Plane upgraded to 1.37 successfully. update.status: Successful.
Time: T+05m  Node group rolling update begins: EC2 instance node-1 cordoned & drained.
Time: T+06m  "checkout-api" has 2 replicas, but BOTH run on node-1 (no anti-affinity).
             Deployment has replicas: 2, but NO PodDisruptionBudget.
Time: T+06m  kubectl drain sends SIGTERM to both checkout-api pods simultaneously.
Time: T+07m  New replacement pods are scheduled on node-2, but node-2 is at memory capacity.
             checkout-api pods enter "Pending".
Time: T+08m  ALB health checks fail (zero healthy targets in Target Group).
             ALB responds to customers with HTTP 502 Bad Gateway!
Time: T+10m  Cluster Autoscaler finishes launching node-3. Replacement pods start and pass probes.
Time: T+11m  Traffic restored. Total user outage: 4 minutes.
```

In this incident, the AWS control plane never went down, but customers experienced a 4-minute outage due to the lack of PodDisruptionBudgets, absence of pod anti-affinity, and insufficient scheduling headroom.

---

## 5. How to Reduce Disruption During Node Rotation

Follow these defensive practices to protect user traffic during node upgrades:

1. **Enforce PodDisruptionBudgets**:
   ```yaml
   apiVersion: policy/v1
   kind: PodDisruptionBudget
   metadata:
     name: checkout-pdb
   spec:
     minAvailable: 1
     selector:
       matchLabels:
         app: checkout
   ```
2. **Spread Replicas Across Nodes and Zones**:
   ```yaml
   topologySpreadConstraints:
     - maxSkew: 1
       topologyKey: kubernetes.io/hostname
       whenUnsatisfiable: DoNotSchedule
       labelSelector:
         matchLabels:
           app: checkout
     - maxSkew: 1
       topologyKey: topology.kubernetes.io/zone
       whenUnsatisfiable: ScheduleAnyway
       labelSelector:
         matchLabels:
           app: checkout
   ```
3. **Configure PreStop Hooks for Connection Draining**:
   Give load balancer target groups time to deregister the pod IP before the container shuts down:
   ```yaml
   lifecycle:
     preStop:
       exec:
         command: ["/bin/sh", "-c", "sleep 15"]
   terminationGracePeriodSeconds: 45
   ```
4. **Pre-Provision Spare Node Capacity**:
   Temporarily increase the node group minimum or desired capacity *before* initiating the upgrade so evicted pods have immediate scheduling headroom without waiting for autoscaling.

---

## 6. Common Upgrade Failure Modes

| Issue | Cause | Fix |
|---|---|---|
| **`kubectl drain` hangs indefinitely** | A pod without a replica (standalone pod) or a PDB with `minAvailable: 100%` blocks eviction. | Inspect the stuck pod. Relax PDB constraints or use `--ignore-daemonsets --delete-emptydir-data`. |
| **CoreDNS crash loops after upgrade** | Add-on version was updated before the control plane completed its upgrade. | Always update the control plane *first*, then update CoreDNS. |
| **Helm releases fail with `rendered manifests contain a resource that already exists`** | Old CRDs were removed or renamed in the new Kubernetes release. | Update CRD definitions manually before upgrading Helm charts. |
| **Evicted pods stuck in `Pending` with `VolumeNodeAffinityConflict`** | Pod requires an EBS volume in AZ A, but replacement nodes only exist in AZ B. | Use Multi-AZ node provisioning or adopt Amazon EFS for shared multi-AZ storage. |

---

## Check Yourself

<details>
<summary>1. A company runs an EKS cluster on version 1.34. The current target version is 1.37. Can you run <code>aws eks update-cluster-version --kubernetes-version 1.37</code> directly?</summary>

**No.** Amazon EKS strictly requires sequential minor version upgrades. You cannot skip minor versions. You must execute three separate upgrades in order: first upgrade from 1.34 to 1.35, verify add-ons and workloads, then upgrade from 1.35 to 1.36, and finally from 1.36 to 1.37.

</details>

<details>
<summary>2. Why does staying on an older Kubernetes version on EKS for two years increase your AWS control plane bill sixfold (a 500% increase over the original price)?</summary>

AWS provides **Standard Support** for each EKS Kubernetes version for 14 months at US$0.10/hour (~US$72/month). After 14 months, AWS places the cluster into **Extended Support** for an additional 12 months, charging an extra US$0.50/hour (total US$0.60/hour, or ~$432/month per cluster). The cluster fee increases sixfold, from $0.10/hour to $0.60/hour—this represents a 500% increase over the original price—to offset the cost of maintaining backported security patches for deprecated versions. Keeping clusters updated avoids this financial penalty entirely.

</details>

<details>
<summary>3. Does AWS guarantee that your applications will experience zero downtime during an EKS cluster upgrade?</summary>

**No.** AWS maintains high availability for the EKS managed control plane (etcd and kube-apiserver), but does **not** guarantee workload uptime. Application availability during node draining and AMI replacement depends on workload architecture, including multiple replicas, PodDisruptionBudgets, topology spread constraints, readiness probes, and adequate cluster scheduling capacity.

</details>

---

## Related

- [Kubernetes workloads: Pods, Deployments and Services](/eks/workloads/): understand rolling updates and replica management.
- [What EKS Auto Mode runs for you](/eks/auto-mode-components/): automated node lifecycle and managed add-ons.
- [Handle SIGTERM in every container](/practices/handle-sigterm/): protect active connections while nodes are drained during upgrades.
