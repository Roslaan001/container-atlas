---
title: "Persistent block storage on EKS with Amazon EBS"
description: How to provision and attach Amazon EBS volumes to Kubernetes pods using the EBS CSI driver, StorageClasses, and PersistentVolumeClaims. Understanding multi-AZ scheduling constraints, dynamic volume expansion, and volume attachment troubleshooting.
sidebar:
  order: 8
  label: "Persistent storage with EBS"
atlas:
  type: lesson
  status: locally-tested
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-22
  level: intermediate
  environment: local
  services: [EKS]
  tested_with:
    - Amazon EKS 1.37, AWS EBS CSI Driver v1.38.0
    - kubectl 1.37.0, AWS CLI 2.41.2
  competencies:
    - eks.storage.volumes
  references:
    - title: Amazon EKS User Guide — Amazon EBS CSI driver
      url: https://docs.aws.amazon.com/eks/latest/userguide/ebs-csi.html
    - title: Kubernetes Documentation — Storage Classes
      url: https://kubernetes.io/docs/concepts/storage/storage-classes/
    - title: Kubernetes Documentation — Persistent Volumes
      url: https://kubernetes.io/docs/concepts/storage/persistent-volumes/
  known_limitations:
    - Demonstrates dynamic volume provisioning with gp3 StorageClasses on EKS. In EKS Standard, the AWS EBS CSI Driver add-on must be installed. In EKS Auto Mode, EBS block storage is built in under the driver name ebs.csi.eks.amazonaws.com.
    - Amazon EBS volumes are physically restricted to a single Availability Zone. Cross-AZ attachment is impossible; overcoming this limitation requires WaitForFirstConsumer binding, AZ-aware NodePool provisioning, VolumeSnapshots for cross-AZ recovery, or Amazon EFS for multi-AZ concurrency.
---

Kubernetes was originally built for stateless workloads. When a pod is deleted, its ephemeral storage (`emptyDir`) is immediately destroyed.

For stateful applications—such as databases, message queues (Kafka, RabbitMQ), stateful cache stores, and monitoring engines (Prometheus)—data must survive pod crashes and node restarts. On Amazon Web Services, the primary block storage solution is **Amazon Elastic Block Store (EBS)**.

```text
1. StorageClass ("gp3")
   Provisioner: ebs.csi.aws.com
   volumeBindingMode: WaitForFirstConsumer
         ▲
         │ referenced by
2. PersistentVolumeClaim ("db-data") ──(binds)──► 3. PersistentVolume (pvc-12345)
   Size: 20Gi, Access: ReadWriteOnce               Volume ID: vol-0987654321 (in eu-west-2a)
         ▲                                                    │
         │ mounted into                                       │ EC2 AttachVolume
4. Pod ("postgres-0") ────────────────────────────────────────┘
   Node: ip-10-0-1-15 (must be in eu-west-2a!)
```

---

## 1. The Kubernetes Storage Model: Three Key Primitives

Understanding storage on EKS requires understanding the three-tier abstraction that separates infrastructure from developer declarations:

1. **`StorageClass`**: Created by the platform team. It defines *how* a volume is created: which AWS EBS volume type to use (`gp3`, `io2`), default IOPS, throughput, encryption settings, and the CSI provisioner plugin.
2. **`PersistentVolumeClaim` (PVC)**: Created by the application developer. It represents a request for storage: "I need 20 GiB of storage with `ReadWriteOnce` access using the `gp3` storage class." The developer does not need to know AWS API calls or volume IDs.
3. **`PersistentVolume` (PV)**: Created automatically by the CSI controller in response to a PVC. It represents the actual underlying AWS EBS volume (`vol-0123456789abcdef0`) in your AWS account.

---

## 2. Setting Up Dynamic EBS Provisioning

### Step 1: Define a Modern `gp3` StorageClass

Legacy EKS clusters created a default `gp2` StorageClass using the obsolete in-tree Kubernetes provisioner (`kubernetes.io/aws-ebs`). 

Modern EKS clusters must define a StorageClass using the **AWS EBS CSI Driver**:

```yaml
apiVersion: storage.k8s.io/v1
kind: StorageClass
metadata:
  name: ebs-gp3
  annotations:
    storageclass.kubernetes.io/is-default-class: "true"
provisioner: ebs.csi.aws.com
volumeBindingMode: WaitForFirstConsumer
allowVolumeExpansion: true
parameters:
  type: gp3
  iops: "3000"
  throughput: "125"
  encrypted: "true"
```

> [!IMPORTANT]
> **Always set `volumeBindingMode: WaitForFirstConsumer`.**
> If you leave the default as `Immediate`, the EBS CSI driver creates the EBS volume immediately when the PVC is applied, picking a random Availability Zone (e.g. `eu-west-2b`). If your worker nodes or capacity limits only exist in `eu-west-2a`, your pod will be stuck in `Pending` forever! `WaitForFirstConsumer` delays volume creation until the pod is actually scheduled, guaranteeing that the EBS volume is created in the exact same Availability Zone as the node hosting the pod.

### Step 2: Request Storage via a PersistentVolumeClaim

```yaml
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: app-storage-pvc
  namespace: default
spec:
  accessModes:
    - ReadWriteOnce
  storageClassName: ebs-gp3
  resources:
    requests:
      storage: 20Gi
```

### Step 3: Mount the PVC in a Pod

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: stateful-app
  namespace: default
spec:
  containers:
    - name: app
      image: public.ecr.aws/docker/library/python:3.13-alpine
      command: ["sh", "-c", "echo 'Hello from persistent EBS' >> /data/log.txt && sleep 3600"]
      volumeMounts:
        - name: my-volume
          mountPath: /data
  volumes:
    - name: my-volume
      persistentVolumeClaim:
        claimName: app-storage-pvc
```

When you apply this pod:
1. The scheduler picks an EC2 node (e.g. in `eu-west-2a`).
2. The EBS CSI controller calls AWS `ec2:CreateVolume` in `eu-west-2a`.
3. The CSI node driver calls `ec2:AttachVolume`, mounts the filesystem (ext4 by default), and makes `/data` available to the container.

---

## 3. The Multi-AZ Constraint: The EBS Achilles' Heel

The most critical operational constraint of Amazon EBS is that **an EBS volume is physically bound to a single AWS Availability Zone**:

```text
Availability Zone: eu-west-2a               Availability Zone: eu-west-2b
┌─────────────────────────────────┐        ┌─────────────────────────────────┐
│ EC2 Node A                      │        │ EC2 Node B                      │
│ ┌─────────────────────────────┐ │        │                                 │
│ │ Pod: db-0                   │ │        │                                 │
│ └──────────────┬──────────────┘ │        │                                 │
│                │ mounted to     │        │                                 │
│                ▼                │        │                                 │
│ EBS Volume (vol-123)            │        │                                 │
└─────────────────────────────────┘        └─────────────────────────────────┘
                 │
                 └──► CANNOT ATTACH TO NODE B! Cross-AZ EBS attachment is impossible.
```

If Node A suffers a hardware failure, or if node autoscaling terminates Node A:
- Kubernetes attempts to reschedule Pod `db-0`.
- **The pod can ONLY be scheduled on a node in `eu-west-2a`.**
- If all nodes in `eu-west-2a` are at full capacity and autoscaling cannot launch a new node in `eu-west-2a`, the pod will remain `Pending` indefinitely with a `VolumeNodeAffinityConflict` error.

### Overcoming the Single-AZ Constraint in Production

Because an Amazon EBS volume cannot leave its creation Availability Zone, production architectures use four proven patterns to prevent `VolumeNodeAffinityConflict` deadlocks:

#### 1. Dynamic Zone Alignment via `WaitForFirstConsumer`
Always set `volumeBindingMode: WaitForFirstConsumer` in your `StorageClass`. By delaying volume creation until pod scheduling, Kubernetes ensures the volume is created in an Availability Zone where the node is already healthy and has compute headroom, rather than gambling on a random AZ.

#### 2. AZ-Aware Provisioning in EKS Auto Mode & Karpenter
When a node in `eu-west-2a` is drained during maintenance, Karpenter and EKS Auto Mode automatically read the PersistentVolume's node affinity rules (`topology.ebs.csi.aws.com/zone: eu-west-2a`).
To guarantee that compute is always available in that AZ, ensure your `NodePool` requirements allow Karpenter to launch instances across all active cluster subnets:
```yaml
apiVersion: karpenter.sh/v1
kind: NodePool
metadata:
  name: stateful-nodepool
spec:
  template:
    spec:
      requirements:
        - key: topology.kubernetes.io/zone
          operator: In
          values: ["eu-west-2a", "eu-west-2b", "eu-west-2c"]
        - key: eks.amazonaws.com/instance-family
          operator: In
          values: ["m7g", "c7g", "r7g"]
      nodeClassRef:
        group: eks.amazonaws.com
        kind: NodeClass
        name: default
```
Alternatively, pin dedicated stateful workloads to a specific AZ using pod `nodeAffinity`:
```yaml
affinity:
  nodeAffinity:
    requiredDuringSchedulingIgnoredDuringExecution:
      nodeSelectorTerms:
        - matchExpressions:
            - key: topology.kubernetes.io/zone
              operator: In
              values:
                - eu-west-2a
```

#### 3. Cross-AZ Disaster Recovery via VolumeSnapshots
If an entire AWS Availability Zone experiences an extended outage, EBS volumes in that zone cannot be mounted elsewhere. To recover in an alternate zone without data loss:
1. Create periodic **`VolumeSnapshot`** resources via the EBS CSI Driver snapshot controller.
2. Restore the snapshot into a new `PersistentVolumeClaim` in AZ `b`:
```yaml
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: restored-db-pvc
  namespace: database
spec:
  storageClassName: ebs-gp3
  dataSource:
    name: db-snapshot-2026-11-22
    kind: VolumeSnapshot
    apiGroup: snapshot.storage.k8s.io
  accessModes:
    - ReadWriteOnce
  resources:
    requests:
      storage: 50Gi
```

#### 4. Shared Multi-AZ File Storage via Amazon EFS
When applications require concurrent access from pods in multiple Availability Zones simultaneously (or zero-downtime failover across AZs without volume snapshots), replace Amazon EBS with **Amazon EFS** (`efs.csi.aws.com`). See [Stateful workloads on Amazon EKS: StatefulSets, Multi-AZ storage, and EFS](/eks/stateful-workloads/).

### When to Use EBS vs. EFS vs. S3

| Storage Option | Access Mode | Multi-AZ Access? | Best Used For |
|---|---|---|---|
| **Amazon EBS** | `ReadWriteOnce` (Single node only) | **No** (Locked to one AZ) | High-performance databases (Postgres, MySQL, MongoDB), Kafka, fast local disk. |
| **Amazon EFS** | `ReadWriteMany` (Multiple nodes concurrently) | **Yes** (Shared across all AZs in VPC) | Shared application files, CMS media uploads (WordPress), shared static content. |
| **Amazon S3** | Object API / Mountpoint for S3 | **Yes** (Global / Regional) | Immutable assets, backup storage, model weights, data lake analytics. |

---

## 4. Expanding Volumes on the Fly

With `allowVolumeExpansion: true` in your StorageClass, you can expand an attached EBS volume without restarting the Pod or stopping the database:

1. Edit the PVC:
   ```bash
   kubectl patch pvc app-storage-pvc -p '{"spec":{"resources":{"requests":{"storage":"50Gi"}}}}'
   ```
2. The AWS EBS CSI Driver immediately calls `ec2:ModifyVolume` to expand the EBS volume.
3. Once AWS expands the physical block device, the CSI node driver automatically resizes the underlying `ext4` or `xfs` filesystem while the pod is still actively reading and writing!

---

## 5. EKS Auto Mode Differences

In standard EKS:
- You must install the `aws-ebs-csi-driver` EKS add-on.
- The provisioner is `ebs.csi.aws.com`.

In **EKS Auto Mode**:
- AWS manages EBS CSI block storage natively.
- Auto Mode provides its own dedicated driver name: **`ebs.csi.eks.amazonaws.com`**.
- As verified on AWS in our testing sprint, Auto Mode does *not* create a StorageClass for you by default, so you must create a StorageClass pointing at `ebs.csi.eks.amazonaws.com`:

```yaml
apiVersion: storage.k8s.io/v1
kind: StorageClass
metadata:
  name: auto-ebs
provisioner: ebs.csi.eks.amazonaws.com
volumeBindingMode: WaitForFirstConsumer
parameters:
  type: gp3
```

---

## 6. Troubleshooting Storage Failures

When a stateful pod fails, inspect the PVC and pod events:

| Symptom | Root Cause | Resolution |
|---|---|---|
| **Pod stuck in `Pending` with `VolumeNodeAffinityConflict`** | The EBS volume is in AZ `a`, but the scheduler tried to place the pod in AZ `b`. | Ensure your node pools have capacity in the volume's AZ, or allow autoscaling to provision nodes in that AZ. |
| **`FailedAttachVolume: Multi-Attach error for volume`** | A pod moved to a new node, but the old node has not finished detaching the EBS volume. | Wait up to 6 minutes for the force-detach timeout, or check if the old node was terminated ungracefully. |
| **PVC stuck in `Pending`** | `StorageClass` specifies a non-existent provisioner, or `volumeBindingMode: WaitForFirstConsumer` is waiting for a pod to be scheduled. | Verify `StorageClass` provisioner matches the installed driver (`ebs.csi.aws.com`). If `WaitForFirstConsumer`, the PVC *should* be Pending until a pod uses it! |
| **EBS volume fails to provision with `AccessDenied`** | The CSI driver's IAM role lacks `ec2:CreateVolume` or KMS key permissions. | Verify the EBS CSI Driver IAM role has `AmazonEBSCSIDriverPolicy` and kms permissions if encrypted. |

---

## Check Yourself

<details>
<summary>1. A PVC is created with <code>volumeBindingMode: WaitForFirstConsumer</code>. After 10 minutes, <code>kubectl get pvc</code> still shows status <code>Pending</code>. Has the storage provisioner failed?</summary>

**No.** Under `WaitForFirstConsumer`, the storage provisioner intentionally delays volume creation until a Pod referencing that PVC is scheduled. If no Pod has been deployed, or if the Pod using the PVC cannot be scheduled due to CPU/memory limits, the PVC remains `Pending`. As soon as a valid Pod references it, the volume will be created in the selected node's Availability Zone.

</details>

<details>
<summary>2. Why does a PostgreSQL database running on EKS with an EBS volume experience an outage if its Availability Zone suffers an AWS disruption, even though the cluster has worker nodes running in two other Availability Zones?</summary>

Because an Amazon EBS volume is physically located in a specific Availability Zone (e.g. `eu-west-2a`). It cannot be attached to an EC2 instance in `eu-west-2b`. Even though nodes in AZ `b` are completely healthy, Kubernetes cannot attach the database's EBS volume to them. For multi-AZ database resilience, use database-level replication (e.g. Amazon Aurora or active-standby database pods across AZs) rather than relying on volume reassignment.

</details>

---

## Related

- [Kubernetes workloads: Pods, Deployments and Services](/eks/workloads/): core workload primitives.
- [What EKS Auto Mode runs for you](/eks/auto-mode-components/): Auto Mode's built-in `ebs.csi.eks.amazonaws.com` driver.
- [Fargate task sizes and storage limits](/fargate/task-sizes-and-limits/): comparing EBS with Fargate serverless storage.
