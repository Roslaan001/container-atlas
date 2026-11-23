---
title: "AWS Batch allocation strategies: Capacity management, Spot optimization, and instance selection"
description: Deep dive into AWS Batch allocation strategies. Compare BEST_FIT, BEST_FIT_PROGRESSIVE, SPOT_CAPACITY_OPTIMIZED, and SPOT_PRICE_CAPACITY_OPTIMIZED to balance Spot interruption risk, compute availability, and cloud costs.
sidebar:
  order: 2
  label: "Allocation Strategies"
atlas:
  type: lesson
  status: locally-tested
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-23
  level: intermediate
  environment: local
  services: [Batch]
  tested_with:
    - AWS CLI 2.41.2
    - AWS Batch API 2016-08-10
  competencies:
    - batch.allocation.strategies
    - batch.spot.interruption-resilience
  references:
    - title: Allocation strategies for AWS Batch compute environments
      url: https://docs.aws.amazon.com/batch/latest/userguide/allocation-strategies.html
    - title: Compute environment resource types and instance selection
      url: https://docs.aws.amazon.com/batch/latest/userguide/compute_environment_parameters.html
  known_limitations:
    - Allocation strategies apply specifically to EC2-managed compute environments. Fargate managed environments use serverless capacity pools managed directly by AWS.
---

When managing EC2-based compute environments in AWS Batch, the **allocation strategy** dictates how the Batch scheduler selects Amazon EC2 instance types and Availability Zones to fulfill queued job demands.

Choosing the wrong strategy can cause high Spot interruption rates, excessive infrastructure costs, or severe resource fragmentation that leaves jobs indefinitely stuck in `RUNNABLE`.

---

## 1. Supported Allocation Strategies

AWS Batch supports six distinct allocation strategies across EC2 Managed compute environments:

| Strategy Enum | Target Billing Model | Supported Instance Types | Core Scheduling Behavior |
| :--- | :--- | :--- | :--- |
| **`BEST_FIT_PROGRESSIVE`** *(AWS Recommended On-Demand)* | On-Demand | `optimal` or explicit instance types | Selects additional instance types large enough to fit pending jobs when lowest-cost pool is constrained. Minimizes queue latency. |
| **`BEST_FIT_PROGRESSIVE_ORDERED`** | On-Demand | Explicit instance types only (No `optimal`) | Follows your specified instance type order, attempting to scale the first instance type before progressively falling back to subsequent types. |
| **`BEST_FIT`** *(Legacy)* | On-Demand | Explicit instance types only (No `optimal`) | Strictly packs jobs onto the single cheapest instance type. Fails to scale if that specific instance type is constrained in the Availability Zone. |
| **`SPOT_PRICE_CAPACITY_OPTIMIZED`** *(AWS Recommended Spot)* | Spot | `optimal` or explicit instance types | Evaluates both Spot capacity depth and price. Selects instances from pools with high capacity availability while maximizing discount. |
| **`SPOT_CAPACITY_OPTIMIZED`** | Spot | `optimal` or explicit instance types | Selects instances strictly from pools with the highest capacity depth, ignoring price. Minimizes Spot interruption risk. |
| **`SPOT_CAPACITY_OPTIMIZED_PRIORITIZED`** | Spot | Explicit instance types only (No `optimal`) | Selects from high-capacity Spot pools while prioritizing instance types higher up in your configured list. |

### Compute Environment Compatibility
Not all compute environments support allocation strategies:

- **EC2 Managed (`Type: EC2` or `Type: SPOT`):** **Supported.** AWS Batch provisions and scales EC2 instances using the selected strategy.
- **EC2 Unmanaged:** **Not applicable.** The customer provisions and scales instances manually; Batch only places containers on pre-existing instances.
- **Fargate & Fargate Spot (`Type: FARGATE` or `Type: FARGATE_SPOT`):** **Not supported.** Fargate is serverless; AWS manages compute capacity pools behind the scenes. Passing an EC2 allocation strategy to a Fargate compute environment returns a validation error.

---

## 2. On-Demand Strategies: `BEST_FIT` vs. Progressive Options

### The Problem with Legacy `BEST_FIT`
`BEST_FIT` attempts to pack jobs into the single cheapest instance type defined in your compute environment. 
- If you specify `c5.large`, `c5.xlarge`, and `c5.2xlarge`, Batch will attempt to schedule all jobs on `c5.large` if they fit.
- **The Failure Mode**: If the AWS Region or target Availability Zone runs low on `c5.large` capacity, Batch will not automatically pivot to `c5.xlarge`. Jobs accumulate in the queue in a `RUNNABLE` state despite larger capacity being readily available.

### Why You Should Use `BEST_FIT_PROGRESSIVE`
`BEST_FIT_PROGRESSIVE` is AWS's recommended default for On-Demand environments:
1. It first attempts to launch the most cost-effective instance type that satisfies the job's vCPU and memory requirements.
2. If that instance type encounters capacity constraints or takes too long to provision, it immediately progresses to larger, alternative instance types in your configuration.
3. It fully supports the **`optimal`** instance keyword, allowing AWS Batch to select across modern general-purpose, compute-optimized, and memory-optimized instance families (such as C6i, M6i, and R6i).

If you must guarantee a specific hierarchy of instance types (e.g. prioritizing instances with local NVMe SSDs first), use **`BEST_FIT_PROGRESSIVE_ORDERED`** with an explicit ordered list of instance types.

---

## 3. Spot Allocation Strategies: Balancing Price and Interruptions

EC2 Spot instances offer up to a **90% discount** compared to On-Demand pricing by utilizing spare EC2 capacity. However, AWS can reclaim Spot instances with a 2-minute interruption notice whenever On-Demand demand surges.

AWS Batch offers three Spot allocation strategies:

```text
┌────────────────────────────────────────────────────────────────────────┐
│                        SPOT_CAPACITY_OPTIMIZED                         │
│                                                                        │
│   Pool A (Interruption risk: 2%, Price: $0.05/hr) ◄── SELECTED         │
│   Pool B (Interruption risk: 8%, Price: $0.03/hr)                      │
│                                                                        │
│   Priority: Lowest possible interruption probability.                  │
└────────────────────────────────────────────────────────────────────────┘

┌────────────────────────────────────────────────────────────────────────┐
│              SPOT_PRICE_CAPACITY_OPTIMIZED (AWS Recommended)           │
│                                                                        │
│   Pool A (Interruption risk: 2%, Price: $0.05/hr)                      │
│   Pool B (Interruption risk: 3%, Price: $0.032/hr) ◄── SELECTED        │
│                                                                        │
│   Priority: Highest price discount among deep-capacity pools.          │
└────────────────────────────────────────────────────────────────────────┘
```

- **`SPOT_PRICE_CAPACITY_OPTIMIZED` (AWS Recommended Default):** Evaluates Spot pools that have deep capacity pools, and among those pools, picks the ones with the lowest prices. This delivers the best compromise between low interruption rates and maximum cost savings.
- **`SPOT_CAPACITY_OPTIMIZED`:** Chooses instances purely based on capacity depth, without looking at price differences. Suitable for long-running batch jobs where an interruption incurs high restart costs.
- **`SPOT_CAPACITY_OPTIMIZED_PRIORITIZED`:** Same capacity-depth selection as `SPOT_CAPACITY_OPTIMIZED`, but respects the order in which instance types are defined in your compute environment. Useful when workloads strongly prefer a specific architecture (e.g., graviton `c7g` before `c6g`) while running on Spot.

### 1. `SPOT_CAPACITY_OPTIMIZED`
- **Mechanism**: Inspects real-time Amazon EC2 capacity telemetry and launches instances strictly from pools with the lowest historical and predicted interruption frequency.
- **When to Use**: Long-running batch jobs (e.g., 1 to 4 hours) where re-running an interrupted job incurs significant wasted time and S3 I/O overhead.

### 2. `SPOT_PRICE_CAPACITY_OPTIMIZED` (Recommended Modern Default)
- **Mechanism**: Identifies the top candidates with deep capacity pools, and then selects the pool offering the lowest Spot price among those options.
- **When to Use**: High-throughput, embarrassingly parallel workloads (e.g., array jobs, image rendering, data sharding) where tasks take less than 30 minutes, or where workloads implement intermediate checkpointing.

---

## 4. Instance Selection: `optimal` vs. Custom Families

AWS Batch allows configuring `InstanceTypes` using either the keyword `optimal` or an explicit list of instance families.

### Option A: Using `InstanceTypes: ["optimal"]`
When `optimal` is specified, AWS Batch dynamically selects instance types from the most cost-effective current-generation instance families:
- **Compute-optimized**: `c4`, `c5`, `c6i`
- **General-purpose**: `m4`, `m5`, `m6i`
- **Memory-optimized**: `r4`, `r5`, `r6i`

> [!TIP]
> **Best Practice for Spot**: Combining `optimal` with `SPOT_PRICE_CAPACITY_OPTIMIZED` gives Batch access to dozens of Spot capacity pools across all configured Availability Zones. This maximizes allocation success and reduces interruption rates to under 5%.

### Option B: Explicit Instance Lists for Specialized Workloads
You must avoid `optimal` and specify explicit instance types when your workload requires:
- **GPU Acceleration**: e.g., `["g4dn.xlarge", "g5.xlarge", "p4d.24xlarge"]`
- **High Memory-to-vCPU Ratios**: e.g., `["r6i.2xlarge", "r6i.4xlarge"]`
- **ARM64 Architecture**: e.g., `["c7g.xlarge", "m7g.xlarge"]` (Graviton processors)
- **Local NVMe SSDs**: e.g., `["i3en.2xlarge", "c6id.2xlarge"]`

---

## 5. Capacity Boundaries & Resource Fragmentation

### Sizing `minvCpus` and `maxvCpus`
- **`MinvCpus: 0` (Scale-to-Zero)**: In non-production or bursty environments, keep `MinvCpus` at 0. AWS Batch will terminate idle EC2 instances after they remain empty for the idle timeout (default 10 minutes), saving money.
- **`MinvCpus > 0` (Pre-Warmed Capacity)**: For latency-sensitive batch pipelines (such as financial trade clearing), keeping a non-zero `MinvCpus` prevents cold-start instance launch delays (~2 minutes).
- **`MaxvCpus` (Hard Financial Ceiling)**: Sets the maximum total vCPUs that AWS Batch can launch across all instances in the compute environment. If pending jobs demand 300 vCPUs but `MaxvCpus` is 128, 172 vCPUs of jobs will remain waiting in `RUNNABLE`.

### Understanding Resource Fragmentation
A common reason jobs get stuck in `RUNNABLE` is **compute fragmentation**:
- Suppose Batch launches an `m6i.xlarge` instance (4 vCPUs, 16 GiB RAM).
- A job requiring 3 vCPUs and 10 GiB RAM is scheduled onto this instance.
- **Residual capacity**: 1 vCPU and 6 GiB RAM remain free on the host.
- If the next queued job requires 2 vCPUs and 4 GiB RAM, it cannot fit on the remaining 1 vCPU of this instance.
- If `MaxvCpus` has been reached, Batch cannot spin up another instance. The job will sit in `RUNNABLE` even though aggregate cluster memory and CPU seem sufficient.

### Distinguishing Capacity Shortages from Configuration Errors

| Observable Symptom | Root Cause Category | Diagnostic Action |
| :--- | :--- | :--- |
| Job in `RUNNABLE`, `minvCpus` reached, Auto Scaling Group at `DesiredCapacity = MaxCapacity` | **Compute Capacity Exhaustion** | Increase `MaxvCpus` or expand allowed instance types. |
| Job in `RUNNABLE`, ASG attempts instance launch but fails with `VcpuLimitExceeded` | **AWS Service Quota Limit** | Request an EC2 vCPU service quota increase in AWS Service Quotas console. |
| Job in `RUNNABLE`, Compute Environment status is `INVALID` | **IAM / VPC Misconfiguration** | Check `statusReason`. Common issues include deleted subnets, invalid security groups, or detached service roles. |
| Job in `RUNNABLE`, instances launch successfully but fail to join ECS cluster | **Host Network / Agent Failure** | Subnets lack route to Internet Gateway or NAT Gateway. EC2 instances cannot register with the ECS control plane. |
