---
title: "AWS Batch architecture: Control plane, compute environments, and the scheduler"
description: Master the architecture and execution model of AWS Batch. Understand how compute environments, job queues, job definitions, and the scheduling loop coordinate containerized batch workloads across EC2 and Fargate.
sidebar:
  order: 1
  label: "Architecture & Internals"
atlas:
  type: lesson
  status: aws-verified
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-23
  level: intermediate
  environment: aws
  services: [Batch, Fargate]
  aws_region: eu-west-2
  tested_with:
    - AWS CLI 2.41.2
    - AWS Batch API 2016-08-10
  competencies:
    - batch.concepts.architecture
    - batch.compute.fargate-vs-ec2
  references:
    - title: AWS Batch architecture and components
      url: https://docs.aws.amazon.com/batch/latest/userguide/what-is-batch.html
    - title: AWS Batch job lifecycle
      url: https://docs.aws.amazon.com/batch/latest/userguide/job_states.html
    - title: AWS Batch scheduling logic
      url: https://docs.aws.amazon.com/batch/latest/userguide/scheduling-logic.html
  known_limitations:
    - Focuses on managed compute environments (Fargate and EC2). Unmanaged compute environments (where users provision and register custom container instances) are covered in companion operations material.
---

AWS Batch is a fully managed batch orchestration service designed to run hundreds of thousands of batch and High-Performance Computing (HPC) containerized jobs efficiently on AWS.

Unlike long-running service orchestrators (such as Amazon ECS services or Kubernetes Deployments) that maintain a static `desiredCount`, AWS Batch is built for **finite, run-to-completion workloads**. It dynamically plans, schedules, provisions, and scales compute infrastructure strictly in response to queue demand, scaling to zero when the work is done.

---

## 1. Core Architectural Building Blocks

AWS Batch is composed of four foundational constructs:

```text
┌────────────────────────────────────────────────────────────────────────┐
│                          1. Job Definition                             │
│       • Container image (ECR / Public Registry)                        │
│       • vCPU and Memory resource requirements                          │
│       • Execution Role & Task Role                                     │
│       • Command, Environment variables, Parameters                     │
│       • Retry strategy (1-10 attempts, evaluateOnExit)                 │
│       • Timeout (attemptDurationSeconds)                               │
└──────────────────────────────────┬─────────────────────────────────────┘
                                   │ Used to submit
                                   ▼
┌────────────────────────────────────────────────────────────────────────┐
│                              2. Jobs                                   │
│       • Unit of work submitted to a Job Queue                          │
│       • Single job, Array job (up to 10,000 tasks), or Multi-Node      │
│       • Inherits job definition; allows container runtime overrides    │
└──────────────────────────────────┬─────────────────────────────────────┘
                                   │ Placed into
                                   ▼
┌────────────────────────────────────────────────────────────────────────┐
│                           3. Job Queue                                 │
│       • Holds submitted jobs waiting for compute capacity              │
│       • Priority integer (1-1000; higher integer = higher priority)    │
│       • State: ENABLED / DISABLED                                      │
│       • Ordered list of 1 to many Compute Environments                 │
└──────────────────────────────────┬─────────────────────────────────────┘
                                   │ Evaluated by Scheduler
                                   ▼
┌────────────────────────────────────────────────────────────────────────┐
│                       4. Compute Environment                           │
│       • Managed (AWS handles EC2/Fargate autoscaling) vs Unmanaged     │
│       • Compute Type: FARGATE, FARGATE_SPOT, EC2, SPOT                 │
│       • Allocation Strategy (BEST_FIT_PROGRESSIVE, SPOT_CAPACITY_...)  │
│       • Capacity limits (minvCpus, maxvCpus)                           │
│       • Subnets, Security Groups, Instance Types                       │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 2. End-to-End Architecture & Responsibilities

The diagram below illustrates how AWS Batch coordinates jobs across the AWS container ecosystem:

```mermaid
flowchart TD
    Client["Client / API / Airflow / Step Functions"] -->|submit-job| BQ["AWS Batch Job Queue\n(Priority 1..1000)"]
    
    subgraph ControlPlane ["AWS Batch Managed Control Plane"]
        Scheduler["Batch Job Scheduler\n• Evaluates Queue Priority\n• Checks Job Dependencies\n• Evaluates CE Capacity"]
        BQ --> Scheduler
    end

    subgraph ComputeEnv ["Compute Environment (Managed)"]
        direction TB
        FargatePool["Serverless Fargate Pool\n(0.25 - 16 vCPU)"]
        EC2Pool["EC2 Auto Scaling Fleet\n(Spot / On-Demand)"]
    end

    Scheduler -->|Provisions compute| ComputeEnv
    
    subgraph External ["Supporting AWS Services"]
        ECR["Amazon ECR\n(Container Layers)"]
        CW["CloudWatch Logs\n(/aws/batch/job)"]
        IAM["AWS IAM\n(Execution & Task Roles)"]
        EB["Amazon EventBridge\n(State Change Events)"]
    end

    ComputeEnv -->|Pull image| ECR
    ComputeEnv -->|Assume role| IAM
    ComputeEnv -->|Push stdout/stderr| CW
    Scheduler -->|Emit state change| EB
```

### Shared Responsibility Breakdown

| Component | Managed by AWS | Managed by Operator |
| :--- | :--- | :--- |
| **Batch Control Plane** | Job state database, queue ordering, dependency resolution, API availability. | N/A (Serverless control plane). |
| **Scheduler Engine** | Matching pending jobs to compute environments, calculating aggregate vCPU demands. | Setting queue priorities, job retry policies, and timeout durations. |
| **Compute Scaling** | Provisioning MicroVMs (Fargate) or adjusting Auto Scaling groups (EC2). | Defining `minvCpus` and `maxvCpus`, selecting instance types, and setting allocation strategies. |
| **Networking & Egress** | N/A | Subnet IP sizing, VPC routing, Internet Gateway, and NAT Gateway configurations. |
| **Workload Code** | Isolating container execution. | Writing idempotent container code, graceful signal handling, and output persistence to S3. |

---

## 3. The Job Lifecycle State Machine

Every AWS Batch job progresses through a formal state machine:

```text
SUBMITTED ──► PENDING ──► RUNNABLE ──► STARTING ──► RUNNING ──► SUCCEEDED
    │            │           │            │            │
    └────────────┴───────────┴────────────┴────────────┴──────► FAILED
```

### Step-by-Step State Transitions

1. **`SUBMITTED`**:
   The job has been accepted by the AWS Batch API and recorded in the database.
2. **`PENDING`**:
   The job is waiting on prerequisite job dependencies (e.g., waiting for an upstream data extraction job to finish successfully). If there are no dependencies, jobs skip immediately to `RUNNABLE`.
3. **`RUNNABLE`**:
   The job has satisfied all dependencies and is queued waiting for available compute capacity.
   - The Batch scheduler inspects the compute environments mapped to this queue.
   - If capacity is available, the job moves to `STARTING`.
   - If capacity is saturated or being provisioned, the job remains in `RUNNABLE`.
4. **`STARTING`**:
   Compute infrastructure is being allocated.
   - On **Fargate**: A dedicated Firecracker MicroVM is spun up, and an elastic network interface (ENI) is bound.
   - On **EC2**: The underlying EC2 instance completes boot, registers with the cluster, and the container image layers are pulled from ECR.
5. **`RUNNING`**:
   The container process is actively executing on compute resources. Container `stdout` and `stderr` stream directly to AWS CloudWatch Logs.
6. **`SUCCEEDED` / `FAILED`**:
   - If all essential containers exit with **code 0**, the job transitions to `SUCCEEDED`.
   - If any container exits with a **non-zero exit code**, is terminated by the Linux OOM-killer (code 137), breaches its `attemptDurationSeconds` timeout, or encounters an infrastructure failure, the job transitions to `FAILED`. If retry attempts remain, the scheduler places the job back into `RUNNABLE`.

---

## 4. Empirical Verification from AWS `eu-west-2`

During our real-world benchmark in `eu-west-2` (Job ID: `f7cb2b64-2040-47f1-b152-e60cd7d28ebb`), we captured verbatim state transition elapsed times:

```text title="Real AWS Batch State Transitions"
[+0s] Job submitted: f7cb2b64-2040-47f1-b152-e60cd7d28ebb
[+2s] Job status: SUBMITTED
[+5s] Job status: RUNNABLE
[+19s] Job status: STARTING
[+22s] Job status: RUNNING
[+51s] Job status: SUCCEEDED
```

### Key Latency Observations:
- **Scheduler Queuing Time** (`SUBMITTED` $\rightarrow$ `RUNNABLE`): **3 seconds**.
- **Fargate Provisioning Time** (`RUNNABLE` $\rightarrow$ `STARTING` $\rightarrow$ `RUNNING`): **17 seconds** to provision the serverless MicroVM and initiate execution.
- **Job Duration**: The workload executed, slept 3 seconds, flushed CloudWatch logs, and reported clean exit code 0 in **29 seconds**.

---

## 5. Security & IAM Architecture

Running batch containers securely requires up to four distinct IAM roles:

```text
┌────────────────────────────────────────────────────────────────────────┐
│                        1. AWS Batch Service Role                       │
│  arn:aws:iam::aws:policy/service-role/AWSBatchServiceRole              │
│                                                                        │
│  Assumed by: batch.amazonaws.com                                       │
│  Purpose: Allows Batch to manage EC2 instances, Auto Scaling groups,    │
│           launch templates, and ECS cluster registration.              │
└────────────────────────────────────────────────────────────────────────┘

┌────────────────────────────────────────────────────────────────────────┐
│                      2. Job Execution IAM Role                         │
│  arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy │
│                                                                        │
│  Assumed by: ecs-tasks.amazonaws.com (Infrastructure bootstrap)        │
│  Purpose: Pulls images from ECR, writes logs to CloudWatch, and        │
│           retrieves secrets from Secrets Manager / Parameter Store.    │
└────────────────────────────────────────────────────────────────────────┘

┌────────────────────────────────────────────────────────────────────────┐
│                         3. Job Task IAM Role                           │
│  Application-specific least-privilege policy                           │
│                                                                        │
│  Assumed by: Your batch application code inside the container          │
│  Purpose: Read/write permissions for Amazon S3 buckets, DynamoDB,      │
│           SQS queues, and RDS database credentials.                    │
└────────────────────────────────────────────────────────────────────────┘

┌────────────────────────────────────────────────────────────────────────┐
│                     4. EC2 Instance Profile Role                       │
│  arn:aws:iam::aws:policy/service-role/AmazonEC2ContainerServiceforEC2Role│
│                                                                        │
│  Assumed by: EC2 container host OS (EC2 compute environments only)     │
│  Purpose: Allows host ecs-agent to communicate with the ECS control    │
│           plane and register instances into the cluster.               │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 6. Real-Time Observability via EventBridge

AWS Batch publishes real-time state changes to **Amazon EventBridge**. This enables reactive, event-driven pipelines without polling `DescribeJobs`:

### Example Event Pattern (Failed Job Alert)
```json
{
  "source": ["aws.batch"],
  "detail-type": ["Batch Job State Change"],
  "detail": {
    "status": ["FAILED"],
    "jobQueue": ["arn:aws:batch:eu-west-2:111122223333:job-queue/production-queue"]
  }
}
```

When matched, EventBridge can trigger an SNS topic for on-call notification, fire an AWS Lambda remediation function, or initiate a Step Functions rollback workflow.
