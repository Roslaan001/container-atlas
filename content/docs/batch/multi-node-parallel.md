---
title: "AWS Batch multi-node parallel jobs: Distributed training, MPI, and Elastic Fabric Adapter"
description: Architect distributed High-Performance Computing (HPC) and multi-node machine learning training on AWS Batch. Master main-child node coordination, cluster placement groups, OpenMPI, and Elastic Fabric Adapter (EFA).
sidebar:
  order: 7
  label: "Multi-Node Parallel (MNP)"
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-23
  level: advanced
  environment: local
  services: [Batch]
  tested_with:
    - AWS CLI 2.41.2
    - AWS Batch API 2016-08-10
  competencies:
    - batch.architecture.multi-node-parallel
    - batch.compute.fargate-vs-ec2
  references:
    - title: Multi-node parallel jobs in AWS Batch
      url: https://docs.aws.amazon.com/batch/latest/userguide/multi-node-parallel-jobs.html
    - title: Elastic Fabric Adapter (EFA) on AWS Batch
      url: https://docs.aws.amazon.com/batch/latest/userguide/efa.html
  known_limitations:
    - Multi-Node Parallel jobs strictly require Amazon EC2 compute environments and cannot execute on AWS Fargate. Real-world multi-node EFA clusters require specialized multi-GPU or high-bandwidth networking instances.
---

Standard AWS Batch jobs and array jobs are designed for **loosely coupled, embarrassingly parallel tasks** where individual containers run in total isolation without inter-node communication.

However, High-Performance Computing (HPC) simulations (such as computational fluid dynamics and weather modeling) and distributed large-language model (LLM) training (such as PyTorch Distributed Data Parallel / DeepSpeed) require **tightly coupled parallel computing**: dozens or hundreds of container nodes must communicate continuously with microsecond-level latency over high-bandwidth interconnects.

**AWS Batch Multi-Node Parallel (MNP)** provides native orchestration for these distributed workloads.

---

## 1. MNP Architecture: Main Node vs. Child Nodes

In a Multi-Node Parallel job, AWS Batch provisions a dedicated fleet of EC2 instances that function as a single unified cluster:

```text
                           Multi-Node Parallel Job
                           numNodes: 4, mainNode: 0
                                      │
         ┌────────────────────────────┼────────────────────────────┐
         ▼                            ▼                            ▼
   Main Node (Index: 0)       Child Node (Index: 1)        Child Node (Index: 2)
  IP: 10.99.10.10             IP: 10.99.10.25              IP: 10.99.10.42
  Role: Orchestrator / Rank 0 Role: Worker / Rank 1        Role: Worker / Rank 2
  Runs: mpirun / torchrun     Runs: SSH / Worker Daemon    Runs: SSH / Worker Daemon
         │                            ▲                            ▲
         └──────── MPI / NCCL ────────┴────────────────────────────┘
               (Communicating over low-latency Cluster Placement Group)
```

### Core MNP Concepts:
1. **Main Node (`mainNode: 0`)**: The primary coordinator instance (Rank 0). It typically executes the orchestrator process (e.g. `mpirun`, `torchrun`, or the parameter server) and initiates communication with worker nodes via SSH or direct socket connections.
2. **Child / Worker Nodes**: Instances dedicated to distributed computation. They run SSH daemons or framework listener processes waiting for instructions from the main node.
3. **Job Lifecycle Rules**:
   - **The Main Node Dictates Job Fate**: When the container on the main node exits with **code 0**, AWS Batch marks the entire multi-node job as `SUCCEEDED` and automatically terminates all child node containers.
   - If the main node crashes or exits with a non-zero code, the entire job transitions to `FAILED` immediately.
   - If a child node crashes before the main node finishes, the main node receives an MPI/network error and exits, causing the job to fail.

---

## 2. Injected Environment Variables

Inside every participating container node, AWS Batch injects variables that allow distributed frameworks to configure their cluster topology automatically:

| Injected Variable | Description | Example on Node 2 |
| :--- | :--- | :--- |
| **`AWS_BATCH_JOB_NODE_INDEX`** | The unique 0-indexed integer assigned to this specific node. | `2` |
| **`AWS_BATCH_JOB_NUM_NODES`** | The total number of nodes allocated to the multi-node job. | `4` |
| **`AWS_BATCH_JOB_MAIN_NODE_INDEX`** | The node index designated as the main node coordinator. | `0` |
| **`AWS_BATCH_JOB_MAIN_NODE_PRIVATE_IPV4_ADDRESS`** | The private IP address of the main node. | `10.99.10.10` |

---

## 3. Declarative Multi-Node Job Definition

MNP job definitions use `type: "multinode"` and define **`nodeProperties`**:

```json
{
  "jobDefinitionName": "distributed-mpi-job",
  "type": "multinode",
  "nodeProperties": {
    "numNodes": 4,
    "mainNode": 0,
    "nodeRangeProperties": [
      {
        "targetNodes": "0:",
        "container": {
          "image": "111122223333.dkr.ecr.eu-west-2.amazonaws.com/hpc-openmpi:latest",
          "command": ["mpirun", "--allow-run-as-root", "-np", "16", "/opt/simulation/run.bin"],
          "resourceRequirements": [
            {"type": "VCPU", "value": "4"},
            {"type": "MEMORY", "value": "16384"}
          ],
          "linuxParameters": {
            "sharedMemorySize": 8192
          }
        }
      },
      {
        "targetNodes": "1:3",
        "container": {
          "image": "111122223333.dkr.ecr.eu-west-2.amazonaws.com/hpc-openmpi:latest",
          "command": ["/usr/sbin/sshd", "-D"],
          "resourceRequirements": [
            {"type": "VCPU", "value": "4"},
            {"type": "MEMORY", "value": "16384"}
          ]
        }
      }
    ]
  }
}
```

### Explaining `nodeRangeProperties`:
- **`targetNodes: "0:"`**: Configures the main coordinator container on node index 0. It executes `mpirun` targeting all 16 total cores across the cluster.
- **`targetNodes: "1:3"`**: Configures nodes 1 through 3 as workers running the SSH daemon (`sshd -D`), ready to receive remote MPI execution requests from node 0.

---

## 4. Networking, Placement, and Elastic Fabric Adapter (EFA)

Because MNP tasks communicate heavily across instance boundaries, the network infrastructure must be optimized to prevent latency bottlenecks:

### 1. Cluster Placement Groups
Always launch MNP EC2 compute environments inside an Amazon EC2 **Cluster Placement Group**:
- Instances in a cluster placement group are packed into the same physical server rack inside the same Availability Zone.
- Delivers non-blocking, full-bisection 100 Gbps to 400 Gbps network bandwidth with sub-millisecond latencies.

### 2. Self-Referencing Security Groups
Instances in an MNP job must communicate freely with each other across all ports. Configure the compute environment's security group with a **self-referencing ingress rule**:
```yaml
SecurityGroupIngress:
  - IpProtocol: -1
    Description: Allow all intra-cluster MPI traffic between worker nodes
    SourceSecurityGroupId: !Ref BatchClusterSecurityGroup
```

### 3. Elastic Fabric Adapter (EFA) for Extreme Scale
For large-scale distributed machine learning (e.g. 64+ GPUs) or MPI workloads:
- Enable **Elastic Fabric Adapter (EFA)** on supported instances (e.g. `p4d`, `g5`, `c6in`).
- EFA provides an OS-bypass hardware network interface that allows the container application (via Libfabric and NCCL) to communicate directly with the network interface hardware, reducing inter-node transfer latency from milliseconds to microseconds.
