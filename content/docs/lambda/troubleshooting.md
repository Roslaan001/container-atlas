---
title: "AWS Lambda container troubleshooting playbook: Diagnosing deployment rejections, cold-start crashes, and exit codes"
description: Complete diagnostic workflows for containerized AWS Lambda functions. Investigate deploy-time image rejections, decode CloudWatch REPORT lines, fix init timeouts, resolve exec format errors, and debug container exit codes.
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
  services: [Lambda]
  tested_with:
    - AWS CLI 2.41.2
    - CloudWatch Logs
  competencies:
    - lambda.diagnose.image-errors
    - lambda.diagnose.readonly-fs
  references:
    - title: Troubleshooting issues in AWS Lambda
      url: https://docs.aws.amazon.com/lambda/latest/dg/troubleshooting.html
    - title: Viewing AWS Lambda execution logs
      url: https://docs.aws.amazon.com/lambda/latest/dg/monitoring-cloudwatchlogs.html
---

Debugging AWS Lambda container images requires a structured approach because failures occur across distinct architectural stages: **Deploy-time image validation**, **MicroVM initialization**, and **Runtime handler execution**.

---

## 1. Quick Diagnostic Decision Matrix

| Symptom / Error Message | Failure Phase | Root Cause | Immediate Remediation |
| :--- | :--- | :--- | :--- |
| `InvalidParameterValueException: The image manifest, config or layer media type ... is not supported` | Deploy-time | Docker Buildx pushed multi-platform index with `unknown/unknown` attestation. | Rebuild with `--provenance=false`. |
| `Runtime.ExitError: exec format error` | Init Phase | Processor architecture mismatch (e.g. `x86_64` binary on `arm64` Lambda). | Match Docker `--platform` to function `--architectures`. |
| `Init: Timeout` / `Task timed out after 10.00 seconds` (Init) | Init Phase | Code outside handler (DB connects, large model downloads) exceeded 10s init cap. | Move heavy initialization inside handler, or increase memory to allocate dedicated vCPU. |
| `Task timed out after 15.00 seconds` | Invoke Phase | Handler execution exceeded configured function timeout. | Increase function timeout (up to 900 seconds / 15 minutes) or fix downstream bottleneck. |
| `Runtime.InvalidEntrypoint` / `Runtime.HandlerNotFound` | Init Phase | `CMD` or `ENTRYPOINT` points to missing file, bad module, or incorrect handler path. | Ensure handler path matches `module_name.function_name` and file has `755` permissions. |
| `[Errno 30] Read-only file system` / `EROFS` | Init / Invoke | Container code attempted to write files to `/var/task` or root filesystem. | Set `TMPDIR=/tmp` and redirect scratch paths to `/tmp`. |
| `Runtime.ExitError: signal: killed` (Max Memory Used == Memory Size) | Invoke Phase | Container process exceeded memory limit; terminated by kernel OOM-killer. | Increase configured function memory size (up to 10,240 MB). |

---

## 2. Anatomy of the CloudWatch REPORT Line

Every Lambda invocation concludes with a structured `REPORT` log line:

```
REPORT RequestId: 4f6b2e10-12ab-4c3d-8e5f-9a0b1c2d3e4f
Duration: 45.21 ms
Billed Duration: 358 ms
Memory Size: 1024 MB
Max Memory Used: 82 MB
Init Duration: 312.45 ms
```

### Critical Signals to Inspect:
1. **`Init Duration`**: Present **only on cold starts**. If `Init Duration` exceeds 1,000 ms, your static import block is heavy or your function is throttled due to fractional CPU (< 1,769 MB memory).
2. **`Max Memory Used` vs `Memory Size`**: If `Max Memory Used` is within 10% of `Memory Size`, your container is at imminent risk of OOM termination (`signal: killed`).
3. **`Billed Duration` Discrepancy**: On warm invocations, `Billed Duration = ceil(Duration)`. On cold starts, `Billed Duration = ceil(Init Duration + Duration)`.

---

## 3. Detailed Root Cause Analysis & Fixes

### Error A: OCI Image Manifest Rejection
- **Log Output**:
  ```
  An error occurred (InvalidParameterValueException) when calling the CreateFunction operation:
  The image manifest, config or layer media type for the source image ... is not supported.
  ```
- **Investigation**: Inspect the ECR image manifest using the AWS CLI:
  ```bash
  aws ecr batch-get-image \
    --repository-name orders-fn \
    --image-ids imageTag=v1 \
    --query "images[].imageManifest" \
    --output text | jq .
  ```
  If `mediaType` is `application/vnd.oci.image.index.v1+json`, Docker pushed an index containing multiple manifests.
- **Remediation**:
  Rebuild and push using:
  ```bash
  docker build --platform linux/amd64 --provenance=false -t $ECR_URI:v1 .
  ```

---

### Error B: Architecture Mismatch (`exec format error`)
- **Log Output**:
  ```
  RequestId: c3e0a6d1-... Error: Runtime.ExitError
  /var/rapid/init: line 1: /var/lang/bin/python: cannot execute binary file: Exec format error
  ```
- **Investigation**: Verify the image architecture and the Lambda configuration:
  ```bash
  # Check image architecture:
  docker inspect $LOCAL_IMAGE --format '{{.Architecture}}'
  
  # Check Lambda configuration:
  aws lambda get-function-configuration \
    --function-name orders-fn \
    --query "Architectures"
  ```
- **Remediation**: Re-compile for the correct target platform:
  ```bash
  docker build --platform linux/arm64 --provenance=false -t $ECR_URI:v1-arm .
  aws lambda update-function-configuration \
    --function-name orders-fn \
    --architectures arm64
  ```

---

### Error C: Read-Only Filesystem (`EROFS`)
- **Log Output**:
  ```
  [ERROR] OSError: [Errno 30] Read-only file system: '/var/task/app.log'
  Traceback (most recent call last):
    File "/var/task/app.py", line 12, in <module>
      logging.basicConfig(filename='app.log', level=logging.INFO)
  ```
- **Investigation**: Code outside or inside the handler attempted to write directly to the current working directory (`/var/task`), which is immutable.
- **Remediation**:
  Redirect logging and temporary files to `/tmp`:
  ```python
  import logging, os
  
  # Log to stdout (CloudWatch captures this automatically)
  logging.basicConfig(level=logging.INFO)
  
  # If file writes are strictly necessary, use /tmp:
  temp_file = os.path.join("/tmp", "output.dat")
  with open(temp_file, "w") as f:
      f.write("processed data")
  ```

---

## 4. Useful CloudWatch Insights Queries

### Query 1: Find Functions Suffering OOM and Memory Pressure
```sql
fields @timestamp, @requestId, @maxMemoryUsed / 1000000 as maxMemMB, @memorySize / 1000000 as allocatedMemMB
| filter @message like /REPORT/
| filter maxMemMB > (allocatedMemMB * 0.85)
| sort maxMemMB desc
| limit 20
```

### Query 2: Benchmark Cold-Start Init Durations
```sql
filter @type = "REPORT"
| stats count(*) as totalInvocations,
        count(@initDuration) as coldStarts,
        avg(@initDuration) as avgColdStartMs,
        max(@initDuration) as maxColdStartMs,
        avg(@duration) as avgExecutionMs
  by bin(1h)
```
