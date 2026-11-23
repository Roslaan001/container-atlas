# Evidence: ECS Fargate Service Lifecycle, Deployment Circuit Breaker, and Credential Isolation

This directory contains reproducible test code, infrastructure definitions, captured logs, and empirical telemetry for:
- [`content/docs/ecs/deployments.md`](../../content/docs/ecs/deployments.md)
- [`content/docs/ecs/security-iam.md`](../../content/docs/ecs/security-iam.md)
- [`content/docs/ecs/networking.md`](../../content/docs/ecs/networking.md)
- [`content/docs/ecs/autoscaling.md`](../../content/docs/ecs/autoscaling.md)
- [`content/docs/incidents/ecs-circuit-breaker-rollback.mdx`](../../content/docs/incidents/ecs-circuit-breaker-rollback.mdx)

---

## 1. Experiment Overview & Artifacts

- `stack.yaml`: CloudFormation template provisioning a dedicated 2-AZ VPC, Internet Gateway, 2 public subnets, Application Load Balancer, Target Group (IP target type), ECS Fargate Cluster, Task Execution Role, Task IAM Role, and CloudWatch Log Group.
- `reproduce-ecs.sh`: Automated bash execution harness featuring automated state polling, continuous HTTP background probes, and guaranteed teardown via bash `trap`.
- `run-2026-11-23.log`: Complete verbatim execution log captured from AWS `eu-west-2` (London) on 2026-11-23. Sensitive AWS account IDs and credentials redacted.

---

## 2. Latency Measurement Reclassification

To ensure technical authority, this section distinguishes **directly measured elapsed durations** from **unobservable internal estimates**:

### Directly Measured Latency (Empirical Facts)

| Milestone | Start Timestamp | End Timestamp | Elapsed | Measurement Method & Source Event | Classification |
| :--- | :--- | :--- | :---: | :--- | :--- |
| **Initial Stack Provisioning** | `08:01:29Z` | `08:06:13Z` | **284s** | `aws cloudformation deploy` CLI execution to `CREATE_COMPLETE` event. | **Directly Measured** |
| **Initial Service Stabilization** | `08:06:13Z` | `08:06:17Z` | **4s** | Stack completion to `aws ecs wait services-stable` returning 2 healthy tasks. | **Directly Measured** |
| **Horizontal Scale-Out (2 $\rightarrow$ 4 Tasks)** | `08:06:25Z` | `08:07:14Z` | **49s** | `aws ecs update-service --desired-count 4` CLI call to ALB `DescribeTargetHealth` reporting all 4 targets `healthy`. | **Directly Measured** |
| **Deployment Circuit Breaker Rollback** | `08:07:51Z` | `08:14:27Z` | **396s** (~6.6m) | CloudFormation update with broken v2 task definition to ECS event `(service web) has reached a steady state after deployment was rolled back by deployment circuit breaker`. | **Directly Measured** |
| **Total Stack Teardown** | `08:23:09Z` | `08:27:47Z` | **278s** | `aws cloudformation delete-stack` to stack deletion completion. | **Directly Measured** |

### Internal Fargate Operations (Labelled Estimates)
In previous draft reports, initial task startup was broken into sub-components (task placement ~6s, MicroVM allocation ~28s, image pull ~12s, health check ~18s). 

**Classification Clarification**: These sub-durations are **inferred approximations**. AWS Fargate does not expose internal hypervisor timestamps, MicroVM allocation start/finish times, or raw container image pull durations via standard CloudWatch events or public DescribeTasks APIs. The only authoritative, directly measured metric exposed to operators is total time from API invocation to ALB healthy status (**49 seconds** for scale-out). Internal component breakdowns must be treated as estimates and not asserted as measured telemetry.

---

## 3. Cost Reconciliation & Financial Accounting

- **Region**: `eu-west-2` (London)
- **Experiment Date**: 2026-11-23
- **Total Duration**: 26 minutes 18 seconds (0.438 hours)
- **Billing Data Status**: **Arithmetic Estimate based on official published AWS rates**. (AWS Cost Explorer and Cost & Usage Reports take up to 24 hours to aggregate line items).

### Itemized Resource Breakdown

1. **AWS Fargate Compute (Linux x86)**:
   - Sizing: 0.25 vCPU, 0.5 GB RAM (512 MiB) per task.
   - Rate: $0.04656 per vCPU-hour, $0.00511 per GB-hour.
   - Run profile: 2 tasks for ~17 minutes, burst to 4 tasks for ~2 minutes. Average 2.5 concurrent tasks for 0.283 hours $\approx$ 0.708 task-hours.
   - vCPU: $0.708 \times 0.25 = 0.177\text{ vCPU-hours} \times \$0.04656 = \$0.0082$
   - RAM: $0.708 \times 0.5 = 0.354\text{ GB-hours} \times \$0.00511 = \$0.0018$
   - *Fargate Subtotal*: **$0.0100 USD**
2. **Application Load Balancer**:
   - Base Rate: $0.0252 per ALB-hour.
   - Active Duration: ~25 minutes (0.417 hours).
   - Base Charge: $0.417 \times \$0.0252 = \$0.0105$
   - LCU Usage: Minimum 1 LCU $\times 0.417\text{ hrs} \times \$0.008 = \$0.0033$
   - *ALB Subtotal*: **$0.0138 USD**
3. **AWS Public IPv4 Address Charges** (Mandatory since Feb 1, 2024 at $0.005/IP/hr):
   - ALB: 2 public IPs (across 2 subnets) $\times 0.417\text{ hrs} \times \$0.005 = \$0.0042$
   - Fargate Tasks: Average ~2.5 public task ENIs $\times 0.283\text{ hrs} \times \$0.005 = \$0.0035$
   - *Public IPv4 Subtotal*: **$0.0077 USD**
4. **CloudWatch Logs & Network Transfer**:
   - Ingestion: < 2 MB ingested at $0.57/GB $\approx \$0.0010$
   - Data Transfer: Egress < 5 MB = $0.00
   - *Telemetry Subtotal*: **$0.0010 USD**

**Total Estimated Experiment Cost**: **$0.0325 USD (~$0.033 USD)**  
*(Remaining authorized sprint budget: $49.967 USD)*

---

## 4. Complete Resource Inventory & Cleanup Verification

All resources were tagged with `Project=ContainerAtlas`, `ManagedBy=ContainerAtlas`, and `Experiment=ECSServiceLifecycle`. Cleanup was executed automatically upon script completion and verified across all resource types:

| Resource Type | Resource Identifier / Name | Region | Creation Time | Ownership | Cleanup Verification Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **CloudFormation Stack** | `atlas-ecs-lifecycle` | `eu-west-2` | 2026-11-23 08:01:29Z | ContainerAtlas | **DELETED** (`DELETE_COMPLETE`) |
| **ECS Cluster** | `atlas-ecs-lifecycle` | `eu-west-2` | 2026-11-23 08:02:15Z | ContainerAtlas | **DELETED** (0 clusters in region) |
| **ECS Service** | `atlas-ecs-lifecycle-service` | `eu-west-2` | 2026-11-23 08:03:40Z | ContainerAtlas | **DELETED** |
| **ECS Task Definitions** | `atlas-lifecycle-web:1`, `:2` | `eu-west-2` | 2026-11-23 08:01:45Z | ContainerAtlas | **INACTIVE** (Deregistered) |
| **Application Load Balancer** | `atlas-ecs-lifecycle-alb` | `eu-west-2` | 2026-11-23 08:02:40Z | ContainerAtlas | **DELETED** (0 ALBs in region) |
| **Target Group** | `atlas-ecs-lifecycle-tg` | `eu-west-2` | 2026-11-23 08:02:10Z | ContainerAtlas | **DELETED** |
| **VPC & Subnets** | `vpc-atlas-ecs-lifecycle` | `eu-west-2` | 2026-11-23 08:01:50Z | ContainerAtlas | **DELETED** |
| **Security Groups** | `atlas-ecs-alb-sg`, `atlas-ecs-task-sg` | `eu-west-2` | 2026-11-23 08:02:05Z | ContainerAtlas | **DELETED** |
| **IAM Execution Role** | `atlas-ecs-execution-role` | Global / IAM | 2026-11-23 08:01:40Z | ContainerAtlas | **DELETED** |
| **IAM Task Role** | `atlas-ecs-task-role` | Global / IAM | 2026-11-23 08:01:40Z | ContainerAtlas | **DELETED** |
| **CloudWatch Log Group** | `/container-atlas/ecs-lifecycle` | `eu-west-2` | 2026-11-23 08:01:35Z | ContainerAtlas | **DELETED** |
| **Network Interfaces (ENIs)** | Task & ALB ENIs | `eu-west-2` | 2026-11-23 08:03:10Z | ContainerAtlas | **DETACHED & REMOVED** |
| **Public IPv4 Addresses** | Ephemeral public IPs | `eu-west-2` | 2026-11-23 08:03:10Z | ContainerAtlas | **RELEASED** |
