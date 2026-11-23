---
title: "AWS Batch Spot interruption resilience: Retries, evaluateOnExit, and checkpointing"
description: Build fault-tolerant AWS Batch architectures that leverage up to 90% EC2 Spot discounts. Learn how to handle the 2-minute interruption notice, configure evaluateOnExit retry rules, and implement S3 checkpointing.
sidebar:
  order: 5
  label: "Spot Interruption & Retries"
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-23
  level: advanced
  environment: aws
  services: [Batch]
  aws_region: eu-west-2
  tested_with:
    - AWS CLI 2.41.2
    - AWS Batch API 2016-08-10
  competencies:
    - batch.spot.interruption-resilience
    - batch.allocation.strategies
  references:
    - title: Automated job retries in AWS Batch
      url: https://docs.aws.amazon.com/batch/latest/userguide/job_retries.html
    - title: EC2 Spot instance interruption notices
      url: https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/spot-interruptions.html
  known_limitations:
    - Spot instance interruptions are initiated by AWS capacity demand and cannot be scheduled on demand. Controlled simulation is used to demonstrate retry behavior.
---

Running batch workloads on Amazon EC2 Spot instances or `FARGATE_SPOT` provides up to a **90% discount** compared to On-Demand compute. However, because Spot capacity can be reclaimed by AWS with a **two-minute interruption notice**, batch workloads must be architected for **at-least-once execution** and automated recovery.

If a batch pipeline is not designed for resilience, a single Spot reclamation can corrupt datasets, waste hours of intermediate computation, or loop indefinitely on bad inputs.

---

## 1. The Spot Interruption Lifecycle

When AWS needs to reclaim Spot capacity for On-Demand customers, it initiates a strict 120-second teardown sequence:

```text
Time T = 0s
  AWS identifies Spot capacity reclamation.
  • Event emitted to Amazon EventBridge: "EC2 Spot Instance Interruption Warning"
  • Host IMDS updated at http://169.254.169.254/latest/meta-data/spot/instance-action
       │
       ▼
Time T = 0s to 120s (Graceful Window)
  • Running application intercepts SIGTERM or polls IMDS
  • Application flushes in-memory data to S3 checkpoint
  • Closes database connections and outputs partial progress
       │
       ▼
Time T = 120s (Hard Termination)
  • AWS sends SIGKILL to all remaining container processes
  • Host EC2 instance is terminated
       │
       ▼
AWS Batch Scheduler Action
  • Batch detects instance termination
  • Current job attempt marked FAILED: "Host EC2 (i-1234abcd) terminated."
  • If retries remain: Job status reverts to RUNNABLE
  • Batch allocates replacement capacity and launches attempt #2
```

---

## 2. Granular Retries with `evaluateOnExit`

By default, setting `attempts: 3` in a job definition retries the job on **any** failure. This is often dangerous:
- If a job fails because of a code syntax error, bad SQL query, or missing data file (exit code `1`), retrying it 3 times simply burns money and delays the pipeline.
- If a job fails because of a Spot interruption or infrastructure crash, it **should** be retried immediately.

AWS Batch provides **`evaluateOnExit`** to define fine-grained retry rules based on exit codes and status reasons:

### Production Job Definition Example with `evaluateOnExit`
```json
{
  "jobDefinitionName": "resilient-data-processor",
  "type": "container",
  "platformCapabilities": ["EC2"],
  "retryStrategy": {
    "attempts": 4,
    "evaluateOnExit": [
      {
        "onStatusReason": "Host EC2 *",
        "action": "RETRY"
      },
      {
        "onExitCode": "137",
        "action": "EXIT"
      },
      {
        "onExitCode": "1",
        "action": "EXIT"
      },
      {
        "onReason": "*",
        "action": "RETRY"
      }
    ]
  },
  "timeout": {
    "attemptDurationSeconds": 7200
  },
  "containerProperties": {
    "image": "111122223333.dkr.ecr.eu-west-2.amazonaws.com/analytics:v1.0",
    "resourceRequirements": [
      {"type": "VCPU", "value": "4"},
      {"type": "MEMORY", "value": "16384"}
    ]
  }
}
```

### Rule Evaluation Logic:
1. **Rule 1 (`Host EC2 *`)**: If the instance is reclaimed by Spot or hardware failure, status reason contains `Host EC2 ...`. Action is **`RETRY`**.
2. **Rule 2 (Exit Code `137`)**: Exit code 137 typically indicates the Linux Out-Of-Memory (OOM) killer terminated the container because it exceeded 16,384 MiB. Retrying on the same instance sizing will simply crash again. Action is **`EXIT`** (Fail-Fast).
3. **Rule 3 (Exit Code `1`)**: Application code crashed with an unhandled exception. Action is **`EXIT`**.
4. **Rule 4 (`*`)**: Catch-all fallback.

---

## 3. Idempotency & Checkpointing Architecture

When a job is interrupted by Spot and re-launched, attempt #2 must not duplicate work or produce corrupt output.

### 1. At-Least-Once Processing and Idempotency
Ensure all database writes and S3 outputs are idempotent:
- **Use Deterministic Output Keys**: Instead of writing to `s3://bucket/output.csv` (which gets overwritten or appended to), write to `s3://bucket/outputs/${AWS_BATCH_JOB_ID}/${AWS_BATCH_JOB_ATTEMPT}.parquet`.
- **Database Upserts**: Use SQL `ON CONFLICT DO UPDATE` or DynamoDB `PutItem` rather than blind appends.

### 2. Intermediate Checkpointing via Amazon S3
For long-running jobs (e.g. 1 hour processing a 10-million row dataset):
1. Partition work into chunks (e.g. every 100,000 records).
2. At the end of each chunk, write a checkpoint file to S3:
   ```text
   s3://my-batch-checkpoints/job-77ec2ebd/checkpoint.json
   { "last_processed_id": 4500000, "timestamp": "2026-11-23T09:40:00Z" }
   ```
3. When the container boots, check if `checkpoint.json` exists in S3. If found, resume processing from record `4,500,001` instead of restarting from row 0.

### Intercepting the 2-Minute Warning in Python
```python
import signal
import sys
import time

interrupted = False

def handle_sigterm(signum, frame):
    global interrupted
    print("[WARN] Received SIGTERM! Reclaiming Spot capacity in < 120s. Saving checkpoint...")
    interrupted = True
    save_checkpoint_to_s3()
    sys.exit(0)

signal.signal(signal.SIGTERM, handle_sigterm)

def save_checkpoint_to_s3():
    # Write current progress to S3
    print("[INFO] Checkpoint saved successfully.")

# Main batch processing loop
for chunk in dataset:
    if interrupted:
        break
    process_chunk(chunk)
```

---

## 4. Timeout Protection: `attemptDurationSeconds`

A critical reliability control for batch workloads is **`attemptDurationSeconds`** (configured under `timeout` in the job definition or job submission):

```json
"timeout": {
  "attemptDurationSeconds": 1800
}
```

### Why Timeout is Mandatory in Production:
- If a container experiences an infinite loop, deadlocks waiting for an external database lock, or hangs on an unthrottled HTTP call, AWS Batch will keep the EC2 or Fargate resources allocated indefinitely.
- Without a timeout, a hanging batch job can run for days or weeks, generating massive unexpected cloud bills.
- `attemptDurationSeconds` enforces a hard ceiling (minimum 60 seconds). Once exceeded, Batch terminates the container and transitions the attempt to `FAILED`.
