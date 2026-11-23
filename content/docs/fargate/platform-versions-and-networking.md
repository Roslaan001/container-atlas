---
title: Fargate platform versions and private networking
description: How AWS Fargate platform versions work, why LATEST does not auto-update running tasks, private subnet networking dependencies, and diagnosing ResourceInitializationError failures.
sidebar:
  order: 5
  label: Platform versions & VPC
atlas:
  type: lesson
  services: [Fargate, ECS]
  status: locally-tested
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-23
  level: intermediate
  environment: local
  tested_with:
    - Amazon ECS on AWS Fargate Platform Version 1.4.0
    - AWS CLI 2.41.2
  competencies:
    - fargate.platform.versions
  references:
    - title: AWS Fargate platform versions for Amazon ECS
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/platform_versions.html
    - title: Amazon ECS interface VPC endpoints (AWS PrivateLink)
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/vpc-endpoints.html
    - title: How to resolve ResourceInitializationError on Fargate
      url: https://repost.aws/knowledge-center/ecs-fargate-resourceinitializationerror
---

When running container workloads on AWS Fargate, you do not manage the underlying operating system or hypervisor directly. Instead, AWS encapsulates the runtime environment—the Linux kernel version, the container runtime, and the networking drivers—into a **Fargate Platform Version (PV)**.

Operating Fargate reliably in production requires understanding how platform versions evolve, how the `LATEST` tag behaves, and how to satisfy the networking dependencies of tasks deployed inside private VPC subnets.

---

## 1. What is a Fargate Platform Version?

A Platform Version defines the specific build of the runtime environment that hosts your ECS task:

- The underlying Linux kernel build.
- The Firecracker microVM hypervisor configuration.
- The container runtime interface (CRI).
- The AWS VPC network plugin for Task ENIs.
- The task metadata endpoint version.

### Evolution of Platform Versions

| Platform Version | Key Features & Architecture Changes | Status |
|---|---|---|
| **1.4.0** | Migrated runtime to **Firecracker MicroVMs**; raised default ephemeral storage to **20 GiB**; attached Task ENIs before container launch; added **Amazon EFS** volume support; introduced **Task Metadata Endpoint v4**; added network statistics. | **Current Production Standard** (Mapped to `LATEST`) |
| **1.3.0** | Added support for AWS Secrets Manager and SSM Parameter Store secret injection; private registry authentication; CloudWatch Logs PrivateLink integration. | Legacy |
| **1.2.0** | Added private registry authentication with AWS Secrets Manager. | Deprecated |
| **1.1.0** | Added task metadata v2; enhanced container health checks. | Deprecated |
| **1.0.0** | Initial Fargate release; 10 GiB ephemeral storage; Docker runtime on shared hypervisor instances. | Deprecated |

---

## 2. The `LATEST` Trap: Why Tasks Don't Auto-Upgrade

When you create an ECS service or run a standalone task without specifying `platformVersion`, AWS defaults to:

```text
platformVersion: "LATEST"
```

Today, `LATEST` maps to `1.4.0`. However, two common misconceptions cause operational issues:

1. **`LATEST` does not upgrade running tasks:**
   If AWS releases a new platform version (e.g., `1.5.0`) and updates the `LATEST` alias, your running tasks **do not automatically upgrade**. They continue executing on their existing microVM until they are stopped or replaced.
2. **Pinned versions guarantee immutability:**
   In enterprise environments requiring strict change management, explicitly pinning your service to `platformVersion: "1.4.0"` prevents unexpected behavioral changes when AWS eventually points `LATEST` to a future platform version:

```bash
# Pinning platform version in ECS service creation:
aws ecs create-service \
  --cluster production-cluster \
  --service-name order-api \
  --task-definition order-api:12 \
  --desired-count 4 \
  --launch-type FARGATE \
  --platform-version 1.4.0 \
  --network-configuration "awsvpcConfiguration={subnets=[subnet-0a1b2c3d],securityGroups=[sg-01234567],assignPublicIp=DISABLED}"
```

To force running tasks onto a newly released platform version, issue a forced deployment:

```bash
aws ecs update-service \
  --cluster production-cluster \
  --service-name order-api \
  --force-new-deployment
```

---

## 3. Running Fargate in Private Subnets

Production architectures place Fargate tasks inside **private subnets** with `assignPublicIp: DISABLED`. Because the task has no public IPv4 address and cannot route directly to the Internet, Fargate must have a path to reach AWS service endpoints to initialize.

### The Required Endpoints Architecture

Before your container code can execute a single line of logic, the Fargate agent inside the microVM must perform four operations:
1. Authenticate with Amazon ECR.
2. Download container image layers.
3. Retrieve secrets from AWS Secrets Manager or Systems Manager Parameter Store.
4. Stream initial startup logs to Amazon CloudWatch.

```text
+-----------------------------------------------------------------------------------+
| Customer Private Subnet (No Internet Gateway / assignPublicIp=DISABLED)           |
|                                                                                   |
|  +--------------------------------+                                               |
|  | Fargate Task (awsvpc ENI)      |                                               |
|  | Private IP: 10.0.1.42          |                                               |
|  +--------------------------------+                                               |
|       |                     |                      |                     |        |
+-------|---------------------|----------------------|---------------------|--------+
        | Port 443            | Port 443             | Port 443            | S3 API
        v                     v                      v                     v
  +---------------+     +---------------+      +---------------+     +--------------+
  | VPC Interface |     | VPC Interface |      | VPC Interface |     | VPC Gateway  |
  | Endpoint:     |     | Endpoint:     |      | Endpoint:     |     | Endpoint:    |
  | ecr.api       |     | ecr.dkr       |      | logs          |     | s3           |
  +---------------+     +---------------+      +---------------+     +--------------+
```

To provide this connectivity, you must provide either:
- **Option A (NAT Gateway):** Route `0.0.0.0/0` in your private subnet route table to an AWS NAT Gateway in a public subnet.
- **Option B (AWS PrivateLink VPC Endpoints):** Provision VPC Endpoints within the private subnet without requiring any Internet access:

| Endpoint Name | Type | Purpose | Cost Impact |
|---|---|---|---|
| `com.amazonaws.<region>.ecr.api` | Interface (PrivateLink) | ECR API authentication & token generation | ~$7.20/mo + data |
| `com.amazonaws.<region>.ecr.dkr` | Interface (PrivateLink) | Docker image manifest retrieval & registry API | ~$7.20/mo + data |
| `com.amazonaws.<region>.s3` | **Gateway Endpoint** | **ECR image layer blobs are stored in S3** | **$0.00 (Free)** |
| `com.amazonaws.<region>.logs` | Interface (PrivateLink) | CloudWatch Logs `awslogs` driver streaming | ~$7.20/mo + data |
| `com.amazonaws.<region>.secretsmanager` | Interface (PrivateLink) | Decrypting and injecting task secrets | ~$7.20/mo + data |

> [!WARNING]
> A common architectural failure is creating the `ecr.api` and `ecr.dkr` interface endpoints but **forgetting the S3 Gateway endpoint**. ECR stores container manifests in its own database, but stores the actual image layer blobs in Amazon S3. Without the S3 Gateway endpoint, the task authenticates with ECR successfully, but hangs indefinitely and fails when downloading image layers!

---

## 4. Diagnosing `ResourceInitializationError`

If any networking or security dependency fails during microVM initialization, the task immediately stops with exit code 1 or fails during the `PENDING -> STOPPED` transition with `stoppedReason`:

```text
ResourceInitializationError: unable to pull secrets or registry auth...
```

Here is the root-cause diagnostic matrix for the most common initialization errors:

### Error 1: Image Pull Timeout
```text
ResourceInitializationError: failed to invoke ECR plugin to get repository credentials:
dial tcp 3.120.x.y:443: i/o timeout
```
- **Root Cause:** The task is in a private subnet without an outbound path to ECR. Either:
  1. No NAT Gateway exists in the route table for `0.0.0.0/0`.
  2. The VPC Interface Endpoints for `ecr.api` and `ecr.dkr` are missing.
  3. The task's Security Group does not allow outbound HTTPS (port 443) traffic.

### Error 2: Missing S3 Gateway Endpoint
```text
ResourceInitializationError: failed to copy image: dial tcp 52.218.x.y:443: i/o timeout
```
- **Root Cause:** The task authenticated to `ecr.api`, but failed to pull layers from S3.
- **Resolution:** Add an S3 Gateway Endpoint (`com.amazonaws.<region>.s3`) associated with your private subnet's route table.

### Error 3: Task Execution Role Secret Decryption Denied
```text
ResourceInitializationError: unable to pull secrets: unable to retrieve secret from asm:
service call has been retried 1 time(s): AccessDeniedException: User: arn:aws:sts::...:assumed-role/ecsTaskExecutionRole/...
is not authorized to perform: secretsmanager:GetSecretValue on resource: arn:aws:secretsmanager:...
```
- **Root Cause:** The **task execution role** (not the task role) lacks permission to retrieve the secret or lacks `kms:Decrypt` on the KMS key used to encrypt the secret.
- **Resolution:** Attach `secretsmanager:GetSecretValue` and `kms:Decrypt` to `executionRoleArn`.

### Error 4: Subnet IP Address Exhaustion
```text
ServerException: No ENI attached: subnet has no available IP addresses in subnet subnet-0123456789abcdef0
```
- **Root Cause:** The VPC subnet has exhausted all free IPv4 addresses. Because every Fargate task requires a dedicated ENI with a private IP, new tasks cannot be provisioned.
- **Resolution:** Expand subnet CIDR, add additional subnets across multiple Availability Zones to the service network configuration, or decommission orphaned resources.
