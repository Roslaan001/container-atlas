---
title: "Upgrading an Amazon EKS cluster: control plane, add-ons, and nodes"
description: How to plan and execute Amazon EKS Kubernetes version upgrades with zero downtime. API deprecation audits, control plane updates, add-on compatibility, graceful node rotation, and Extended Support cost implications.
sidebar:
  order: 11
  label: "Cluster version upgrades"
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
  └─ AWS updates managed etcd and kube-apiserver instances sequentially (Zero Downtime)
              │
              ▼
Stage 3: Add-Ons and Data Plane (Worker Nodes)
  ├─ Update CoreDNS, VPC CNI, and kube-proxy add-ons
  └─ Rotate Worker Nodes:
       ├── Standard EKS: Cordon and Drain nodes; launch new AMI
       └── EKS Auto Mode: Karpenter automatically rotates nodes during disruption
```

---

## 1. The Three-Stage Upgrade Methodology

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
- AWS upgrades them sequentially. **Your running applications experience zero downtime during the control plane upgrade.**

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

## 2. Preventing Upgrade Disruption: Best Practices

To ensure that node rotation does not drop live traffic during an upgrade:

1. **PodDisruptionBudgets (PDBs)**: Ensure every critical Deployment has a PDB with `minAvailable: 1` or `maxUnavailable: 25%`. The drain process will refuse to terminate a pod if it violates the budget.
2. **Topology Spread Constraints**: Spread replicas across multiple Availability Zones (`topologyKey: topology.kubernetes.io/zone`) so that draining all nodes in one AZ leaves replicas alive in other AZs.
3. **PreStop Hooks and Graceful Termination**: Ensure your containers handle `SIGTERM` and sleep briefly so in-flight requests finish cleanly before the container exits. (See [Handle SIGTERM](/practices/handle-sigterm/)).

---

## 3. Common Upgrade Failure Modes

| Issue | Cause | Fix |
|---|---|---|
| **`kubectl drain` hangs indefinitely** | A pod without a replica (standalone pod) or a PDB with `minAvailable: 100%` blocks eviction. | Inspect the stuck pod. Relax PDB constraints or use `--ignore-daemonsets --delete-emptydir-data`. |
| **CoreDNS crash loops after upgrade** | Add-on version was updated before the control plane completed its upgrade. | Always update the control plane *first*, then update CoreDNS. |
| **Helm releases fail with `rendered manifests contain a resource that already exists`** | Old CRDs were removed or renamed in the new Kubernetes release. | Update CRD definitions manually before upgrading Helm charts. |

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

---

## Related

- [Kubernetes workloads: Pods, Deployments and Services](/eks/workloads/): understand rolling updates and replica management.
- [What EKS Auto Mode runs for you](/eks/auto-mode-components/): automated node lifecycle and managed add-ons.
- [Handle SIGTERM in every container](/practices/handle-sigterm/): protect active connections while nodes are drained during upgrades.
