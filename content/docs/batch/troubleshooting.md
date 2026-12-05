---
title: "AWS Batch troubleshooting playbook: Diagnosing RUNNABLE, STARTING, and exit codes"
description: Complete diagnostic workflows for AWS Batch. Investigate jobs stuck in RUNNABLE or STARTING, decode Linux container exit codes (1, 137, 139, 143), resolve ECR pull errors, and fix network egress routes.
sidebar:
  order: 6
  label: "Troubleshooting Playbook"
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
    - batch.diagnose.playbook
    - batch.diagnose.stuck-jobs
    - observability.logs.find
  references:
    - title: Troubleshooting AWS Batch
      url: https://docs.aws.amazon.com/batch/latest/userguide/troubleshooting.html
    - title: Why is my AWS Batch job stuck in RUNNABLE?
      url: https://repost.aws/knowledge-center/batch-job-stuck-runnable-status
  known_limitations:
    - Diagnostic playbooks focus on AWS Batch APIs and container runtime events. Deep OS-level kernel profiling on EC2 is detailed in companion host diagnostics.
---

When an AWS Batch job encounters an issue, the failure manifests at different stages of the execution lifecycle: jobs get stuck waiting for compute in `RUNNABLE`, fail to pull images in `STARTING`, or crash abruptly in `RUNNING`.

This playbook provides systematic diagnostic trees and evidence-backed resolutions for production AWS Batch operations.

---

## 1. Diagnostic Matrix: Stage-by-Stage

```text
Job Lifecycle:
┌───────────┐      ┌───────────┐      ┌───────────┐      ┌───────────┐
│ SUBMITTED ├───►  │ RUNNABLE  ├───►  │ STARTING  ├───►  │  RUNNING  │
└───────────┘      └─────┬─────┘      └─────┬─────┘      └─────┬─────┘
                         │                  │                  │
                Capacity exhaustion       Image pull         Container crash
                Compute Env INVALID       ECR permissions    Exit code 137 (OOM)
                VPC / Routing failure     ENI failure        Exit code 1 (Crash)
```

---

## 2. Playbook 1: Jobs Stuck in `RUNNABLE`

A job in `RUNNABLE` has passed dependency checks and is waiting for the scheduler to allocate compute capacity. If a job remains in `RUNNABLE` for more than 10 minutes, investigate these 4 root causes in order:

### Root Cause 1.1: Compute Environment is `INVALID`
If the compute environment enters an `INVALID` status, the scheduler stops placing jobs onto it:
```bash
aws batch describe-compute-environments \
  --compute-environments my-compute-env \
  --query "computeEnvironments[0].{Status:status,Reason:statusReason}"
```
- **Common Reason**: `ClientException: Subnet subnet-xyz does not exist` or `Role arn:aws:iam::... has been deleted`.
- **Fix**: Update the compute environment with valid subnets, security groups, and IAM roles.

### Root Cause 1.2: `maxvCpus` Reached or Set to 0
Check the compute environment resource limits:
```bash
aws batch describe-compute-environments \
  --compute-environments my-compute-env \
  --query "computeEnvironments[0].computeResources.{Min:minvCpus,Max:maxvCpus,Desired:desiredvCpus}"
```
- If `maxvCpus` is set to `0`, or if currently running jobs have consumed all available vCPUs up to `maxvCpus`, no new jobs can be scheduled.
- **Fix**: Increase `maxvCpus` via `aws batch update-compute-environment --compute-environment my-ce --compute-resources maxvCpus=512`.

### Root Cause 1.3: EC2 Instances Cannot Register (Missing Internet / NAT Route)
In managed EC2 compute environments, instances launch into your VPC subnets. The host `ecs-agent` daemon must call `ecs.amazonaws.com` to register:
- **Public Subnets**: Instances must have public IPs (`MapPublicIpOnLaunch: true`) and a default route to an Internet Gateway (`0.0.0.0/0 -> igw-xxx`).
- **Private Subnets**: Instances must have a default route to a **NAT Gateway** (`0.0.0.0/0 -> nat-xxx`) or PrivateLink VPC Endpoints for ECS and ECR.
- **Symptom**: EC2 instances appear in the EC2 Console as `running`, but the ECS Cluster shows **0 Container Instances registered**.

### Root Cause 1.4: Job Resource Request Exceeds Largest Available Instance Type
If a job definition requests 32 vCPUs and 128 GiB RAM, but the compute environment only allows `c5.2xlarge` (8 vCPUs), the scheduler can **never** place the job. It will sit in `RUNNABLE` forever.
- **Fix**: Expand `instanceTypes` to include larger instances (e.g. `c5.9xlarge` or `optimal`).

---

## 3. Playbook 2: Jobs Stuck in `STARTING` or Failing to Pull Images

If a job reaches `STARTING` but fails to launch:

### Root Cause 2.1: Image Pull Failure (`CannotPullContainerError`)
The container runtime cannot pull the image from Amazon ECR or Docker Hub.
```bash
aws batch describe-jobs --jobs <job-id> --query "jobs[0].statusReason"
```
Common reasons:
1. **ECR Authentication / IAM**: The job's **execution role** (`executionRoleArn`) lacks the `AmazonECSTaskExecutionRolePolicy` policy (`ecr:GetAuthorizationToken`, `ecr:BatchGetImage`).
2. **Missing Image Tag**: The image tag specified in `containerProperties.image` does not exist in ECR.
3. **Private Subnet without ECR Endpoints**: On Fargate, if running in private subnets, tasks cannot reach ECR unless you have a NAT Gateway or VPC Endpoints for `ecr.api`, `ecr.dkr`, and an S3 Gateway Endpoint for image layer blobs.

---

## 4. Playbook 3: Decoding Container Exit Codes

When a job enters `FAILED`, inspect `container.exitCode` and `statusReason`:

```bash
aws batch describe-jobs \
  --jobs <job-id> \
  --query "jobs[0].container.{ExitCode:exitCode,Reason:reason}"
```

| Exit Code | Signal / Meaning | Root Cause & Diagnostic Workflow |
| :---: | :--- | :--- |
| **`0`** | `SUCCESS` | Normal successful completion. |
| **`1`** | `APPLICATION_ERROR` | Container process crashed or exited with an unhandled exception (e.g. Python traceback, missing configuration file, division by zero). Inspect CloudWatch logs. |
| **`125`** | `DOCKER_RUN_FAIL` | The container engine failed to run the container (invalid docker flags, volume mount failures). |
| **`126`** | `CANNOT_EXECUTE` | The entrypoint binary or command exists but lacks executable permissions (`chmod +x entrypoint.sh`). |
| **`127`** | `COMMAND_NOT_FOUND` | The specified command or binary does not exist inside the container image ($PATH error). |
| **`137`** | `SIGKILL` (128 + 9)<br>**Linux OOM-Killer** | **The container exceeded its configured memory allocation.** The Linux kernel Out-Of-Memory killer terminated the process immediately. Status reason often reports: `OutOfMemoryError: Container killed due to memory usage`.<br>**Resolution**: Increase `memory` in the job definition resource requirements or optimize in-memory allocations. |
| **`139`** | `SIGSEGV` (128 + 11)<br>**Segmentation Fault** | C/C++ or native library memory access violation (null pointer dereference, buffer overflow). Run memory debugging locally (valgrind / gdb). |
| **`143`** | `SIGTERM` (128 + 15)<br>**Graceful Termination** | The container was sent a termination signal. Usually caused by: (1) Job timeout exceeded (`attemptDurationSeconds`), (2) EC2 Spot interruption, or (3) Manual cancellation via `aws batch terminate-job`. |

---

## 5. Playbook 4: Storage Exhaustion (`no space left on device`)

- **On AWS Fargate**: Fargate tasks come with 20 GiB of ephemeral storage by default. If your workload downloads large datasets, expands archives, or generates massive log files, the filesystem fills up.
  - **Resolution**: Expand Fargate ephemeral storage up to 200 GiB in the job definition:
    ```json
    "fargatePlatformConfiguration": {
      "platformVersion": "LATEST"
    },
    "ephemeralStorage": {
      "sizeInGiB": 150
    }
    ```
- **On Amazon EC2**: Configure a custom Launch Template for your compute environment with a larger root EBS volume (e.g. 200 GiB `gp3`), or mount high-throughput Amazon EFS / FSx for Lustre filesystems for shared scratch space.

---

## 6. Diagnostic AWS CLI Cheat Sheet

```bash
# 1. Check all jobs in a queue grouped by state
aws batch list-jobs --job-queue my-queue --job-status RUNNABLE
aws batch list-jobs --job-queue my-queue --job-status FAILED

# 2. Inspect failure reason and container exit code
aws batch describe-jobs --jobs <job-id> \
  --query "jobs[0].{Status:status,Reason:statusReason,ExitCode:container.exitCode,LogStream:container.logStreamName}"

# 3. Retrieve container CloudWatch log output
aws logs get-log-events \
  --log-group-name "/aws/batch/job" \
  --log-stream-name "<log-stream-name>" \
  --query "events[*].message" --output text

# 4. Check why a compute environment is degraded
aws batch describe-compute-environments --compute-environments my-ce \
  --query "computeEnvironments[0].{Status:status,Reason:statusReason}"
```
