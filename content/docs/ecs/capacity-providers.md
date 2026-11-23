---
title: "Amazon ECS on EC2 capacity management: Capacity providers, placement, and draining"
description: An in-depth operational guide to managing EC2 cluster capacity with Amazon ECS Capacity Providers. Understanding Managed Scaling and CapacityProviderReservation, Managed Termination Protection, task placement strategies (binpack, spread), and zero-downtime instance draining.
sidebar:
  order: 7
  label: "EC2 Capacity & Placement"
atlas:
  type: lesson
  status: locally-tested
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-23
  level: advanced
  environment: local
  services: [ECS]
  tested_with:
    - AWS CLI 2.41.2
    - Amazon ECS API 2014-11-13
  competencies:
    - ecs.capacity.ec2-providers
    - ecs.capacity.placement-strategies
    - ecs.concepts.architecture
  references:
    - title: Amazon ECS capacity providers
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/cluster-capacity-providers.html
    - title: Amazon ECS task placement strategies
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task-placement-strategies.html
    - title: Container instance draining in Amazon ECS
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/container-instance-draining.html
  known_limitations:
    - Evaluates ECS on EC2 infrastructure scaling and placement algorithms. Fargate Spot and EC2 Spot interruption mechanics are compared in companion cost guides.
---

When running Amazon ECS on EC2 instances rather than AWS Fargate, you gain full control over operating systems, GPU hardware acceleration, kernel parameter tuning, and custom daemon sets.

However, operating ECS on EC2 requires solving a fundamental scheduling challenge: **how do you ensure that EC2 instances scale dynamically when tasks need capacity, without terminating instances that are actively running production workloads?**

Amazon ECS solves this through **ECS Capacity Providers** and **Managed Scaling**.

---

## 1. How ECS Capacity Providers Work

An ECS Capacity Provider establishes a direct management contract between an **ECS Cluster** and an **EC2 Auto Scaling Group (ASG)**.

```text
┌────────────────────────────────────────────────────────────────────────┐
│                          AMAZON ECS CLUSTER                            │
│                                                                        │
│   Services / Tasks (Demand)                                            │
│   ┌───────────────────────────────────────────────────────────────┐    │
│   │ 5 Tasks Running, 3 Tasks Pending (Waiting for Capacity)       │    │
│   └───────────────────────────────┬───────────────────────────────┘    │
│                                   │                                    │
│                                   ▼                                    │
│   Capacity Provider (Target Capacity: 100%)                            │
│   ┌───────────────────────────────────────────────────────────────┐    │
│   │ Calculates CapacityProviderReservation metric                 │    │
│   │ M = (TasksNeeded / TasksActive) * 100 = (8 / 5) * 100 = 160%  │    │
│   └───────────────────────────────┬───────────────────────────────┘    │
└───────────────────────────────────┼────────────────────────────────────┘
                                    │ Emits Metric to CloudWatch
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│                     EC2 AUTO SCALING GROUP (ASG)                       │
│                                                                        │
│   Scaling Policy: Scales instances up when M > 100%                    │
│   Scale-out: Launches 2 x m5.large instances                           │
│   Managed Termination Protection: Active instances protected from scale-in│
└────────────────────────────────────────────────────────────────────────┘
```

### The `CapacityProviderReservation` Metric Formula
Managed scaling does not evaluate standard EC2 CPU or memory utilization. Instead, the capacity provider calculates the exact ratio of capacity needed by current and pending tasks versus what the active cluster instances can support:

```text
M = (TasksNeeded / TasksActive) * 100
```

- **$M > 100$**: The cluster has more tasks requested than can fit on existing container instances. The ASG triggers **scale-out**.
- **$M = 100$**: The cluster is fully utilized at its target capacity. No scaling action is taken.
- **$M < 100$**: The cluster has idle instance capacity that can be safely consolidated. The ASG triggers **scale-in**.

### Target Capacity Percent
You can configure `targetCapacity` (e.g. 80% instead of 100%):
- At `80%`, the capacity provider maintains a **20% warm spare capacity buffer**. When a sudden traffic spike triggers service autoscaling, tasks place immediately onto existing warm instances without waiting 2–3 minutes for new EC2 instances to boot.

---

## 2. Managed Termination Protection

A major risk in traditional EC2 autoscaling is that the Auto Scaling Group might terminate an EC2 instance that is actively hosting production tasks during a scale-in event.

To prevent this, enable **Managed Termination Protection**:
1. When ECS places a task on an EC2 instance, the capacity provider automatically enables EC2 **Instance Scale-In Protection** on that instance.
2. The ASG is physically forbidden from terminating that instance during scale-in.
3. Only when all non-daemon tasks on that instance have been terminated or migrated does ECS lift the scale-in protection, allowing the ASG to safely terminate the empty instance.

---

## 3. Container Instance Draining

When you need to perform maintenance on an EC2 instance (e.g. updating the AMI, upgrading the Linux kernel, or retiring an AWS hardware node), never terminate the instance abruptly.

Instead, transition the container instance to the `DRAINING` state:

```bash
aws ecs update-container-instances-state \
  --cluster production-cluster \
  --container-instances arn:aws:ecs:.../container-instance-id \
  --status DRAINING
```

### The Draining Lifecycle:
1. The instance status changes from `ACTIVE` to `DRAINING`.
2. The ECS Service Scheduler stops placing new tasks on this instance.
3. For existing service tasks on the instance:
   - ECS launches replacement tasks on other healthy container instances.
   - Once replacement tasks pass target group health checks, the old tasks on the draining instance receive `SIGTERM` and are stopped.
4. Standalone one-off tasks (`RunTask`) in `PENDING` or `RUNNING` status continue running until they complete or are manually stopped.
5. Once the running task count on the instance reaches 0, you can safely terminate the EC2 host.

---

## 4. Task Placement Strategies: Binpack vs. Spread

When a task is launched, the ECS Task Placement Engine evaluates five algorithms:

```text
1. Binpack (Cost Optimization):
   Fills up Instance 1 before touching Instance 2.
   Instance 1: [Task A] [Task B] [Task C] (95% full)
   Instance 2: [Empty] ──► Can be scaled down!

2. Spread (High Availability):
   Distributes tasks evenly across Availability Zones and Instances.
   Instance 1 (AZ-a): [Task A]
   Instance 2 (AZ-b): [Task B]
   Instance 3 (AZ-c): [Task C]
```

### Placement Strategies Reference:

| Strategy | Type | Attribute | Purpose |
|---|---|---|---|
| **`binpack`** | `binpack` | `cpu` or `memory` | Packs tasks onto the fewest possible instances to minimize instance count and reduce EC2 costs. |
| **`spread`** | `spread` | `attribute:ecs.availability-zone` | Distributes tasks across AZs to withstand data center failures. |
| **`spread`** | `spread` | `instanceId` | Distributes tasks across separate EC2 hosts within an AZ. |
| **`random`** | `random` | None | Places tasks randomly across available instances. |

### Combining Strategies in Production
You can chain placement strategies. The most common production pattern for web services balances high availability with cost:
```json
"placementStrategy": [
  {
    "type": "spread",
    "field": "attribute:ecs.availability-zone"
  },
  {
    "type": "binpack",
    "field": "memory"
  }
]
```
*Meaning*: First spread tasks across Availability Zones for disaster resilience, then bin-pack within each AZ to keep the instance count compact.

---

## 5. Task Placement Constraints

Placement constraints enforce strict rules that filter out ineligible container instances:

1. **`distinctInstance`**: Ensures that no two tasks of the same family run on the same EC2 instance:
   ```json
   "placementConstraints": [
     {
       "type": "distinctInstance"
     }
   ]
   ```
2. **`memberOf`**: Uses Cluster Query Language (CQL) to match instance attributes, such as instance type, AMI ID, or custom tags:
   ```json
   "placementConstraints": [
     {
       "type": "memberOf",
       "expression": "attribute:ecs.instance-type =~ t4g.*"
     }
   ]
   ```

---

## 6. Avoiding Resource Fragmentation

A frequent cause of `unable to place a task` errors on EC2 clusters is **memory and CPU fragmentation**:

```text
Instance 1 (2048 MiB Total):  [Used: 1536 MiB]  [Free: 512 MiB]
Instance 2 (2048 MiB Total):  [Used: 1536 MiB]  [Free: 512 MiB]
Cluster Total Free Memory:    1024 MiB
Incoming Task Requirement:    1024 MiB
Result:                       PLACEMENT FAILED!
```

Although the cluster has 1024 MiB of total free memory, no single EC2 instance has a contiguous 1024 MiB block available.
- **Solution 1**: Use the `binpack` placement strategy to prevent tasks from scattering across instances.
- **Solution 2**: Use standard instance sizing ratios that match your task sizes evenly (e.g. 512 MiB tasks on 2048 MiB instances = exactly 4 tasks per host).
- **Solution 3**: Enable Capacity Provider Managed Scaling so the cluster launches a new instance when contiguous placement fails.
