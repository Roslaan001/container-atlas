---
title: "Stateful workloads on Amazon EKS: StatefulSets, Multi-AZ storage, and EFS"
description: How to run stateful applications on Amazon EKS. Overcoming single-AZ EBS volume constraints with StatefulSets, volumeClaimTemplates, headless Services, Amazon EFS for ReadWriteMany (RWX) storage, and distributed database clustering patterns.
sidebar:
  order: 14
  label: "StatefulSets & Multi-AZ storage"
atlas:
  type: lesson
  status: locally-tested
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-22
  level: advanced
  environment: local
  services: [EKS, Storage]
  tested_with:
    - Amazon EKS 1.37, AWS EBS CSI v1.38.0, AWS EFS CSI v2.1.4
    - kubectl 1.37.0, AWS CLI 2.41.2
  competencies:
    - eks.storage.volumes
  references:
    - title: Kubernetes Documentation — StatefulSets
      url: https://kubernetes.io/docs/concepts/workloads/controllers/statefulset/
    - title: Amazon EKS User Guide — Amazon EFS CSI driver
      url: https://docs.aws.amazon.com/eks/latest/userguide/efs-csi.html
    - title: Amazon EKS Best Practices Guide — Storage
      url: https://docs.aws.amazon.com/eks/latest/best-practices/cost-opt-storage.html
  known_limitations:
    - Demonstrates StatefulSet orchestration with EBS PersistentVolumeClaims and Amazon EFS shared storage. While Amazon EBS is restricted to a single Availability Zone, Amazon EFS supports concurrent ReadWriteMany (RWX) access across multiple Availability Zones in the VPC.
    - Single-instance databases mounting a single EBS volume will face downtime if that specific Availability Zone fails. For zero-downtime multi-AZ resilience, use application-level clustered replication across AZs (e.g. Postgres streaming replication, Kafka Raft) or AWS managed engines (Amazon Aurora).
---

Deploying stateful applications—such as PostgreSQL, MySQL, Apache Kafka, ZooKeeper, and Redis—on Amazon EKS requires solving three critical architectural challenges that standard Kubernetes `Deployments` cannot handle:

1. **Unstable Network Identities**: In a Deployment, pods have random ephemeral names (`web-7bf48-abcde`) and dynamic IP addresses. Database replicas cannot reliably identify their primary node.
2. **Shared vs. Independent Storage**: In a Deployment, multiple pods cannot share a single standard Amazon EBS volume because EBS volumes only support `ReadWriteOnce` (RWO) attached to a single EC2 instance at a time.
3. **The Multi-AZ EBS Trap**: Amazon EBS volumes are physically restricted to a single AWS Availability Zone (e.g. `eu-west-2a`). If a worker node dies in `eu-west-2a` and Kubernetes tries to restart the pod on a node in `eu-west-2b`, the pod will remain stuck in `Pending` forever with `VolumeNodeAffinityConflict`!

To solve these challenges, Kubernetes provides **StatefulSets**, and AWS provides two complementary storage engines: **Amazon EBS** (for high-IOPS, single-node block storage) and **Amazon EFS** (for multi-AZ, concurrent shared file storage).

```text
Availability Zone: eu-west-2a               Availability Zone: eu-west-2b
┌─────────────────────────────────┐        ┌─────────────────────────────────┐
│ Pod: postgres-0 (Primary)       │        │ Pod: postgres-1 (Replica)       │
│ DNS: postgres-0.postgres-hs...  │        │ DNS: postgres-1.postgres-hs...  │
│ ┌─────────────────────────────┐ │        │ ┌─────────────────────────────┐ │
│ │ Mounts: data-postgres-0     │ │        │ │ Mounts: data-postgres-1     │ │
│ │ Volume ID: vol-aaa (in 2a)  │ │        │ │ Volume ID: vol-bbb (in 2b)  │ │
│ └──────────────┬──────────────┘ │        │ └──────────────┬──────────────┘ │
└────────────────┼────────────────┘        └────────────────┼────────────────┘
                 │                                          │
                 └─── Streaming Replication (WAL / TCP 5432)─┘
```

---

## 1. How StatefulSets Solve the Identity & Storage Problem

A **`StatefulSet`** guarantees order and uniqueness across three dimensions:

| Dimension | Deployment | StatefulSet |
|---|---|---|
| **Pod Naming** | Random hash: `app-86d74cb564-qrjss` | Deterministic index: `app-0`, `app-1`, `app-2` |
| **DNS Identity** | Shared round-robin ClusterIP | Headless Service provides dedicated DNS for each pod (`app-0.app-svc.default.svc...`) |
| **Storage Provisioning** | One shared PVC or ephemeral disk | **`volumeClaimTemplates`**: Provisions a unique, dedicated PV for *every individual pod index* (`data-app-0`, `data-app-1`) |
| **Scaling Order** | Random parallel termination | Strict sequential order: `app-2` terminates before `app-1`; `app-0` starts before `app-1` |

---

## 2. Declarative Multi-Node StatefulSet with `volumeClaimTemplates`

The following manifest declares a high-availability PostgreSQL cluster with headless service discovery and dedicated EBS storage for each replica:

```yaml
apiVersion: v1
kind: Service
metadata:
  name: postgres-headless
  namespace: database
spec:
  clusterIP: None   # Headless Service (returns Pod IPs directly for individual DNS addresses)
  selector:
    app: postgres
  ports:
    - port: 5432
      name: postgres
---
apiVersion: apps/v1
kind: StatefulSet
metadata:
  name: postgres
  namespace: database
spec:
  serviceName: "postgres-headless"
  replicas: 2
  selector:
    matchLabels:
      app: postgres
  template:
    metadata:
      labels:
        app: postgres
    spec:
      topologySpreadConstraints:
        - maxSkew: 1
          topologyKey: topology.kubernetes.io/zone
          whenUnsatisfiable: DoNotSchedule
          labelSelector:
            matchLabels:
              app: postgres
      containers:
        - name: postgres
          image: public.ecr.aws/docker/library/postgres:16-alpine
          env:
            - name: POSTGRES_PASSWORD
              value: "AtlasDemo2026!"
            - name: PGDATA
              value: /var/lib/postgresql/data/pgdata
          ports:
            - containerPort: 5432
              name: postgres
          volumeMounts:
            - name: data
              mountPath: /var/lib/postgresql/data
  volumeClaimTemplates:
    - metadata:
        name: data
      spec:
        accessModes: ["ReadWriteOnce"]
        storageClassName: "ebs-gp3"
        resources:
          requests:
            storage: 20Gi
```

### What Happens When You Apply This Manifest:
1. `postgres-0` is scheduled first. The scheduler places it in `eu-west-2a`.
2. The dynamic provisioner creates a dedicated 20 GiB EBS volume named `data-postgres-0` bound to `eu-west-2a`.
3. `postgres-0` becomes Ready and registers DNS `postgres-0.postgres-headless.database.svc.cluster.local`.
4. Only after `postgres-0` is healthy does the controller create `postgres-1`.
5. Due to `topologySpreadConstraints` on `topology.kubernetes.io/zone`, the scheduler forces `postgres-1` into `eu-west-2b`.
6. A *separate* 20 GiB EBS volume named `data-postgres-1` is dynamically created in `eu-west-2b`.
7. Each database replica now has its own dedicated, local, high-IOPS EBS volume in a separate Availability Zone, enabling application-level streaming replication across AZs.
8. If a node in `eu-west-2a` is drained, Karpenter and Auto Mode read `data-postgres-0`'s volume node affinity (`topology.ebs.csi.aws.com/zone: eu-west-2a`) and launch a replacement node in `eu-west-2a`, guaranteeing that the pod can remount its volume without hanging.

---

## 3. Solving Multi-AZ Storage: Amazon EFS (`ReadWriteMany`)

When workloads need **shared multi-AZ access** (such as WordPress media directories, ML training datasets, or active-active file processing), Amazon EBS cannot be used.

Instead, deploy the **Amazon EFS CSI Driver** (`efs.csi.aws.com`). Amazon EFS is an AWS-managed NFS file system accessible concurrently from all Availability Zones in your VPC.

```yaml
apiVersion: storage.k8s.io/v1
kind: StorageClass
metadata:
  name: efs-sc
provisioner: efs.csi.aws.com
parameters:
  provisioningMode: efs-ap   # Dynamic provisioning via EFS Access Points
  fileSystemId: fs-0123456789abcdef0
  directoryPerms: "0700"
---
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: shared-efs-pvc
  namespace: default
spec:
  accessModes:
    - ReadWriteMany          # Accessible concurrently by pods across ALL AZs!
  storageClassName: efs-sc
  resources:
    requests:
      storage: 5Gi
```

---

## 4. Architectural Decision: EBS vs. EFS vs. Managed RDS

| Requirement | Amazon EBS (`ebs.csi.aws.com`) | Amazon EFS (`efs.csi.aws.com`) | AWS Managed Database (RDS / Aurora) |
|---|---|---|---|
| **Access Mode** | `ReadWriteOnce` (Single node) | `ReadWriteMany` (Multi-node concurrent) | Network API (Postgres / MySQL client) |
| **Latency** | Sub-millisecond block storage | 1–3 ms NFS file storage | Managed dedicated database engine |
| **Multi-AZ Resilience** | Bound to 1 AZ (requires app replication) | Built-in multi-AZ durability | Automatic multi-AZ failover (<30s) |
| **Best Used For** | Distributed DBs with built-in replication (Kafka, Cassandra, MongoDB). | Shared CMS uploads, build caches, ML training data. | Relational production databases (Postgres, MySQL). |

> [!TIP]
> **Best Practice**: For production relational databases, prefer **Amazon Aurora or AWS RDS**. Running databases in self-managed StatefulSets on EKS requires managing backup snapshots, WAL archiving, schema migrations, and failover automation yourself. Use StatefulSets primarily for software designed specifically for distributed clustering (e.g. Kafka, Elasticsearch, Redis Sentinel).

---

## 5. Troubleshooting StatefulSet Storage

```bash
# Check PVC and VolumeAttachment status
kubectl get pvc -n database
kubectl get volumeattachments

# Check if pod is stuck waiting for volume in another AZ
kubectl describe pod postgres-0 -n database
```

### Common Failure Modes
- **`VolumeNodeAffinityConflict`**:
  - Root cause: Pod `postgres-0` was previously scheduled in `eu-west-2a`, binding `vol-aaa` to `eu-west-2a`. After a node drain, the scheduler tried to place `postgres-0` on a node in `eu-west-2b`.
  - Fix: Ensure node autoscaling (Karpenter / Auto Mode) has subnets and capacity available in the volume's original Availability Zone.
- **`FailedAttachVolume: Volume is already exclusively attached to one node`**:
  - Root cause: Old node crashed uncleanly; AWS EC2 still lists volume as attached.
  - Fix: Wait for Kubernetes `VolumeAttachment` timeout (6–8 minutes) or force-detach via AWS CLI `aws ec2 detach-volume --force`.

---

## Check Yourself

<details>
<summary>1. Why can a Kubernetes Deployment with 3 replicas not safely mount a single Amazon EBS volume formatted with ext4?</summary>

Standard Amazon EBS volumes operate at the block storage layer and support only `ReadWriteOnce` (RWO) attachment. A single volume can be mounted to only one EC2 worker node at a time. Furthermore, standard filesystems like `ext4` or `xfs` have no distributed locking mechanisms; if two operating system kernels attempt to mount and write to the same block device simultaneously, file system corruption will occur immediately.

</details>

<details>
<summary>2. What is the role of a Headless Service (<code>clusterIP: None</code>) in a StatefulSet?</summary>

A standard Kubernetes Service creates a single virtual IP (ClusterIP) that load balances traffic across all backend pods round-robin. A **Headless Service** (`clusterIP: None`) bypasses the virtual IP: Kubernetes CoreDNS creates direct `A` records pointing to each individual pod's private IP (e.g., `postgres-0.postgres-headless...`). This allows database replicas to discover and communicate with specific stateful peers directly.

</details>

---

## Related

- [Persistent block storage on EKS with Amazon EBS](/eks/storage-ebs/): dynamic EBS provisioning, StorageClasses, and volume expansion.
- [Configuring compute in EKS Auto Mode: NodePools and NodeClasses](/eks/auto-mode-nodepools/): multi-AZ subnet selection for Karpenter node placement.
- [Kubernetes workloads: Pods, Deployments and Services](/eks/workloads/): comparing stateless Deployments with stateful controllers.
