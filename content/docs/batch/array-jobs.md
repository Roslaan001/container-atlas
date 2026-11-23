---
title: "AWS Batch array jobs: Parameter sweeps, concurrency control, and dependency graphs"
description: Master AWS Batch array jobs. Learn how to run embarrassingly parallel parameter sweeps, inject the AWS_BATCH_JOB_ARRAY_INDEX environment variable, control concurrency, and construct N_TO_N and SEQUENTIAL dependency graphs.
sidebar:
  order: 3
  label: "Array Jobs & Dependencies"
atlas:
  type: lesson
  status: aws-verified
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-23
  level: intermediate
  environment: aws
  services: [Batch]
  aws_region: eu-west-2
  tested_with:
    - AWS CLI 2.41.2
    - AWS Batch API 2016-08-10
  competencies:
    - batch.jobs.array-processing
  references:
    - title: AWS Batch array jobs documentation
      url: https://docs.aws.amazon.com/batch/latest/userguide/array_jobs.html
    - title: Job dependency types and execution graphs
      url: https://docs.aws.amazon.com/batch/latest/userguide/job_dependencies.html
  known_limitations:
    - Array jobs support up to 10,000 child tasks per submission. Workloads exceeding 10,000 items must be partitioned across multiple array job batches.
---

Many data engineering, scientific simulations, machine learning hyperparameter tuning, and media transcode workloads are **embarrassingly parallel**: thousands of independent items must be processed using the exact same container logic, with each task differing only by an input slice or parameter index.

Submitting thousands of individual jobs via the AWS Batch API creates unnecessary control plane overhead, hits API throttling rate limits, and clutters job queue management.

**AWS Batch Array Jobs** solve this by allowing you to submit a single parent job definition that expands into up to **10,000 child tasks** with a single API call.

---

## 1. How Array Jobs Work

When you submit an array job, AWS Batch creates a single parent job with an array index range from `0` to `size - 1`.

```text
                           Parent Array Job
               ID: 77ec2ebd-fedc-4b1a-931e-905dda743011
               arrayProperties: { size: 3 }
                                  │
         ┌────────────────────────┼────────────────────────┐
         ▼                        ▼                        ▼
     Child Task 0             Child Task 1             Child Task 2
 ID: 77ec2ebd...:0        ID: 77ec2ebd...:1        ID: 77ec2ebd...:2
 AWS_BATCH_JOB_ARRAY_INDEX=0  AWS_BATCH_JOB_ARRAY_INDEX=1  AWS_BATCH_JOB_ARRAY_INDEX=2
 Host: ip-10-98-1-72      Host: ip-10-98-1-76      Host: ip-10-98-1-65
```

### The `AWS_BATCH_JOB_ARRAY_INDEX` Environment Variable
Inside every child container, the AWS Batch runtime automatically injects a special environment variable:
```bash
AWS_BATCH_JOB_ARRAY_INDEX=0
```
Your containerized application reads this variable to partition its work:
- **S3 Sharding**: Download `s3://my-bucket/chunks/part-${AWS_BATCH_JOB_ARRAY_INDEX}.parquet`
- **Database Partitioning**: Process records where `id % 100 == AWS_BATCH_JOB_ARRAY_INDEX`
- **Video Transcoding**: Transcode chunk number `$AWS_BATCH_JOB_ARRAY_INDEX`

---

## 2. Empirical Verification from AWS `eu-west-2`

During our AWS Batch benchmark in London (Job ID: `f5f56df5-e0fa-43c0-8c02-647372f7ffb8`), we submitted an array job of size 3.

### Verbatim CloudWatch Execution Evidence:

```text title="aws logs get-log-events --log-group-name /aws/batch/job"
--- Child 0 (LogStream: atlas-batch-job-def/default/6c1d2a0e5f3a4ad0b3a7a1955847477e) ---
=== ATLAS BATCH EXECUTION START ===
Worker array index: 0
Worker hostname: ip-10-98-1-72.eu-west-2.compute.internal
Mon Nov 23 09:35:01 UTC 2026
=== ATLAS BATCH EXECUTION END ===

--- Child 1 (LogStream: atlas-batch-job-def/default/f1e09d98182c4f3d9d3dcb82c5b6ff0e) ---
=== ATLAS BATCH EXECUTION START ===
Worker array index: 1
Worker hostname: ip-10-98-1-76.eu-west-2.compute.internal
Mon Nov 23 09:35:01 UTC 2026
=== ATLAS BATCH EXECUTION END ===

--- Child 2 (LogStream: atlas-batch-job-def/default/a1389eaf270c48ec98343d53865e3c32) ---
=== ATLAS BATCH EXECUTION START ===
Worker array index: 2
Worker hostname: ip-10-98-1-65.eu-west-2.compute.internal
Mon Nov 23 09:35:02 UTC 2026
=== ATLAS BATCH EXECUTION END ===
```

### Key Technical Findings:
1. **Parallelism Across Hosts**: Child 0, Child 1, and Child 2 launched simultaneously across three distinct private IP targets (`10.98.1.72`, `10.98.1.76`, `10.98.1.65`).
2. **Execution Velocity**: All three tasks launched, executed, and successfully transitioned to `SUCCEEDED` in **52 seconds** total.
3. **Array Child Identifiers**: Individual child jobs are addressable by appending `:<index>` to the parent job ID (e.g. `f5f56df5-e0fa-43c0-8c02-647372f7ffb8:0`).

---

## 3. Submitting and Inspecting Array Jobs via AWS CLI

### Submitting an Array Job
```bash
aws batch submit-job \
  --job-name video-transcode-array \
  --job-queue high-priority-queue \
  --job-definition ffmpeg-transcoder \
  --array-properties size=100
```

### Monitoring Array Progress via `statusSummary`
When you query a parent array job with `describe-jobs`, AWS Batch provides a real-time aggregate dictionary of child states:
```bash
aws batch describe-jobs \
  --jobs 77ec2ebd-fedc-4b1a-931e-905dda743011 \
  --query "jobs[0].arrayProperties.statusSummary"
```
Output:
```json
{
  "SUBMITTED": 0,
  "PENDING": 0,
  "RUNNABLE": 0,
  "STARTING": 2,
  "RUNNING": 10,
  "SUCCEEDED": 88,
  "FAILED": 0
}
```

> [!IMPORTANT]
> When querying child jobs using `aws batch list-jobs`, do **not** supply `--job-queue`. The parameters `--job-queue` and `--array-job-id` are mutually exclusive. Use only:
> ```bash
> aws batch list-jobs --array-job-id 77ec2ebd-fedc-4b1a-931e-905dda743011
> ```

---

## 4. Job Dependency Graphs

AWS Batch supports defining dependencies between jobs, creating Directed Acyclic Graphs (DAGs) without requiring external orchestrators.

### 1. Sequential Array Dependencies (`SEQUENTIAL`)
In a `SEQUENTIAL` dependency, child task $i$ will not start until child task $i - 1$ has successfully completed (`SUCCEEDED`).
- **Use Case**: Rolling stateful processing or rate-limited external API calls where tasks must be staggered sequentially without launching 100 concurrent requests.
```bash
aws batch submit-job \
  --job-name stateful-pipeline \
  --job-queue processing-queue \
  --job-definition worker-task \
  --array-properties size=10 \
  --depends-on type=SEQUENTIAL
```

### 2. $N$-to-$N$ Array Dependencies (`N_TO_N`)
In an `N_TO_N` dependency between two array jobs of identical size, child task $i$ of Job B will start only after child task $i$ of Job A has succeeded.
- **Use Case**: Staged pipeline. Job A splits and filters data chunk $i$; Job B trains a model on data chunk $i$. Child 5 of Job B can begin immediately after Child 5 of Job A finishes, without waiting for the rest of Job A to finish.

```mermaid
flowchart LR
    subgraph JobA ["Job A (Preprocessing Array: size=3)"]
        A0["Child 0"]
        A1["Child 1"]
        A2["Child 2"]
    end

    subgraph JobB ["Job B (Training Array: size=3)"]
        B0["Child 0"]
        B1["Child 1"]
        B2["Child 2"]
    end

    A0 -->|N_TO_N| B0
    A1 -->|N_TO_N| B1
    A2 -->|N_TO_N| B2
```

CLI submission for Job B:
```bash
aws batch submit-job \
  --job-name stage2-training \
  --job-queue training-queue \
  --job-definition trainer-task \
  --array-properties size=3 \
  --depends-on jobId=job-A-id,type=N_TO_N
```

---

## 5. Failure Handling in Array Jobs

When a child task fails in an array job:
1. **Independent Fate**: Other children continue running independently unless explicitly cancelled.
2. **Parent Array Status**: The parent job will remain in `RUNNING` until all children have either succeeded or failed. If even one child exits with a non-zero exit code, the parent job transitions to `FAILED` once all children terminate.
3. **Retries**: You can configure individual child retries via the job definition's `retryStrategy`. If child 4 fails due to an intermittent network glitch, Batch retries only child 4 up to its configured `attempts` limit.
