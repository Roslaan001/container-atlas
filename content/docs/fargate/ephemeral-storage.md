---
title: Work within Fargate task storage
description: The default 20 GiB ephemeral storage on Fargate, how to raise it up to 200 GiB in ECS task definitions, storage pricing, and when a workload needs an Amazon EFS or EBS volume instead.
sidebar:
  order: 3
  label: Task storage
atlas:
  type: lesson
  services: [Fargate, ECS, EKS]
  status: locally-tested
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-22
  level: intermediate
  environment: local
  tested_with:
    - Amazon ECS RegisterTaskDefinition with ephemeralStorage
    - AWS CLI 2.41.2
  competencies:
    - fargate.storage.ephemeral
  references:
    - title: Fargate task ephemeral storage for Amazon ECS
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/fargate-task-storage.html
    - title: Amazon ECS task storage options
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/using_data_volumes.html
    - title: AWS Fargate pricing
      url: https://aws.amazon.com/fargate/pricing/
---

Every container running on AWS Fargate needs disk space to unpack its container image, write temporary files to `/tmp`, write application logs, and buffer request payloads.

Because Fargate is serverless, you do not manage EC2 instances or attach host EBS volumes manually. Instead, Fargate provisions managed **ephemeral storage** for each task. Understanding how much storage you get by default, what consumes it, how to scale it, and when to switch to persistent storage prevents tasks failing with `no space left on device`.

---

## 1. Default ephemeral storage

On Amazon ECS with **Fargate platform version 1.4.0 or later**, every task receives a minimum of **20 GiB of free ephemeral storage**.

This 20 GiB is included in the base vCPU and memory pricing of the task; there is no additional line item on your bill as long as you do not request extra disk space.

On Amazon EKS, Pods running on Fargate also receive a default 20 GiB ephemeral storage volume backed by the underlying microVM.

### What consumes the 20 GiB?

The 20 GiB is shared across all containers in the task:

1. **Uncompressed container image layers:** When Fargate pulls your image from ECR, it decompresses every layer into the container root filesystem. A 2 GiB compressed Docker image can expand to 6 GiB on disk. If your task definition defines multiple containers (e.g., an application container plus an Envoy sidecar and a Datadog agent), the decompressed images of **all** containers share this storage.
2. **Container writable layers:** Any file written by the running container that is not mounted to an external volume.
3. **EmptyDir and bind mounts:** Ephemeral scratch directories shared between containers in the same task.
4. **Application swap (if enabled):** ECS allows configuring Linux swap on Fargate, which is carved out of the ephemeral storage allocation.

If the combined usage of uncompressed images and runtime writes exceeds 20 GiB, the task fails during startup (`CannotPullContainerError: write /var/lib/docker/...: no space left on device`) or crashes during runtime.

---

## 2. Raising ephemeral storage up to 200 GiB

If your task processes large files (such as video rendering, ETL batches, ML inference model weights, or large zip archives), you can configure up to **200 GiB** of ephemeral storage per task.

### ECS task definition configuration

Add the top-level `ephemeralStorage` parameter to your task definition:

```json
{
  "family": "video-transcoder",
  "networkMode": "awsvpc",
  "requiresCompatibilities": ["FARGATE"],
  "cpu": "2048",
  "memory": "4096",
  "ephemeralStorage": {
    "sizeInGiB": 100
  },
  "containerDefinitions": [
    {
      "name": "transcoder",
      "image": "123456789012.dkr.ecr.eu-west-2.amazonaws.com/transcoder:v1.4",
      "essential": true
    }
  ]
}
```

Constraints:
- Minimum value: `21` GiB (anything $\le 20$ GiB uses the default 20 GiB allocation).
- Maximum value: `200` GiB.
- Integer values only.

### Storage pricing

AWS bills for ephemeral storage requested above the default 20 GiB baseline:

$$\text{Billed Storage} = \max(0, \text{Requested GiB} - 20)$$

In `eu-west-2` and `us-east-1`:
- Rate: **US$0.000111 per GB-hour** (~US$0.08 per GB-month).
- If you configure `sizeInGiB: 100`, you pay for $100 - 20 = 80\text{ GiB}$:
  $$80 \times \$0.000111 = \$0.00888\text{ per task-hour}$$
- Running a 100 GiB task continuously for 30 days costs approximately **US$6.40/month** in additional storage fees.

---

## 3. Ephemeral vs persistent storage

Ephemeral storage is tied to the **lifecycle of the task's execution environment**:

| Characteristic | Ephemeral storage | Amazon EFS volume | Amazon EBS volume on ECS |
|---|---|---|---|
| **Persistence** | Deleted when task stops | Persists indefinitely | Persists independently |
| **Sharing** | Isolated to single task | Shared across hundreds of tasks (`ReadWriteMany`) | Attached to single task (`ReadWriteOnce`) |
| **Max capacity** | 200 GiB | Petabytes (elastic) | Up to 16 TiB |
| **Performance** | High IOPS (local NVMe SSD) | Latency dependent on throughput mode | Provisioned IOPS / gp3 throughput |
| **Pricing** | $0.000111/GB-hr above 20 GiB | ~$0.30/GB-month (Standard) | Standard EBS pricing ($0.08/GB-month gp3) |

> [!WARNING]
> Ephemeral storage is **strictly non-persistent**. If a container crashes, the task stops, or Fargate Spot reclaims capacity, all data stored in ephemeral storage is permanently lost. Never use ephemeral storage for databases or stateful user data.

---

## 4. When a workload needs a mounted volume

Choose an alternative storage mechanism when your workload requirements exceed ephemeral storage boundaries:

### 1. Amazon EFS (Shared persistent filesystem)
Use EFS when:
- Multiple concurrent tasks must read and write to the same shared filesystem (e.g., content management systems like WordPress, shared machine learning training datasets).
- Data must survive task restarts and redeployments.
- Storage requirements exceed 200 GiB.

Configure an EFS volume in your task definition:
```json
{
  "volumes": [
    {
      "name": "shared-data",
      "efsVolumeConfiguration": {
        "fileSystemId": "fs-0123456789abcdef0",
        "transitEncryption": "ENABLED",
        "authorizationConfig": {
          "accessPointId": "fsap-0123456789abcdef0",
          "iam": "ENABLED"
        }
      }
    }
  ]
}
```

### 2. Amazon EBS volume attachment on ECS Fargate
Amazon ECS allows attaching dedicated Amazon EBS volumes (`gp3`, `io2`) directly to ECS Fargate tasks at runtime.

Use EBS on Fargate when:
- Your application requires single-node persistent block storage with low single-digit millisecond latency (e.g., transactional databases, message queues, Elasticsearch nodes).
- You need up to 16 TiB of dedicated storage or high IOPS (up to 64,000 IOPS).
- Data must be preserved across task deployments while retaining the serverless compute model of Fargate.

Configure an EBS volume attachment in your service definition using the `serviceConnectConfiguration` or task volume parameters:
```json
{
  "volumes": [
    {
      "name": "db-storage",
      "configuredAtLaunch": true
    }
  ]
}
```

### 3. Amazon S3 object storage
If your workload processes bulk files, batch data, or backups, mounting a filesystem is often an anti-pattern. Interacting directly with **Amazon S3** via the AWS SDK provides:
- Unlimited storage scale.
- High throughput multi-part upload and range-read downloads.
- Significantly lower cost (US$0.023/GB-month vs US$0.30/GB-month for EFS).
- No file-locking or POSIX permission bottlenecks.

---

## 5. Troubleshooting task storage errors

### Error: `no space left on device` during task startup
```text
ResourceInitializationError: failed to invoke ECR plugin to get repository credentials:
write /var/lib/docker/tmp/...: no space left on device
```
- **Cause:** The decompressed container images exceed the available root storage.
- **Resolution:**
  1. Inspect base images and remove unneeded build dependencies, package caches (`apt clean`, `yum clean all`), or test artifacts using multi-stage Docker builds.
  2. Increase `ephemeralStorage.sizeInGiB` in the task definition to accommodate the uncompressed layers.

### Error: `write error: No space left on device` at runtime
```text
OSError: [Errno 28] No space left on device: '/tmp/output.tar.gz'
```
- **Cause:** Application wrote temporary files, logs, or batch downloads exceeding remaining ephemeral capacity.
- **Resolution:**
  1. Configure application logging to stream directly to stdout/stderr (captured by awslogs log driver) rather than writing local log files.
  2. Add an automatic cleanup routine for temporary files in `/tmp`.
  3. Increase `ephemeralStorage.sizeInGiB` to give the task sufficient scratch workspace.
