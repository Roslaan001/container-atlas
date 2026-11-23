---
title: "AWS Lambda container security & VPC networking: Read-only filesystems, /tmp storage, and Hyperplane ENIs"
description: Master the security and network architecture of AWS Lambda container images. Understand the immutable read-only root filesystem, configuring ephemeral storage (/tmp) quotas up to 10 GB, non-root user execution, and AWS Hyperplane VPC ENI mechanics.
sidebar:
  order: 5
  label: "Security & Networking"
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
    - VPC Hyperplane ENI
  competencies:
    - lambda.security.execution-environment
  references:
    - title: Securing AWS Lambda execution environments
      url: https://docs.aws.amazon.com/lambda/latest/dg/lambda-security.html
    - title: Configuring Lambda ephemeral storage (/tmp)
      url: https://docs.aws.amazon.com/lambda/latest/dg/configuration-ephemeral-storage.html
    - title: Configuring a Lambda function to access resources in a VPC
      url: https://docs.aws.amazon.com/lambda/latest/dg/configuration-vpc.html
---

Lambda containers execute within a hardened security sandbox that differs fundamentally from traditional container runtimes like Docker, ECS on EC2, or Kubernetes.

Understanding these runtime boundaries prevents common security misconfigurations and deployment failures.

---

## 1. The Immutable Read-Only Root Filesystem

In AWS Lambda, **the entire root filesystem is mounted strictly read-only**.

```
/
├── bin/          [Read-Only]
├── etc/          [Read-Only]
├── var/task/     [Read-Only - Container Application Code]
└── tmp/          [Read-Write - Ephemeral Scratch Storage]
```

### Consequences for Container Workloads
- Applications cannot write log files to `./logs/` or `/var/log/`.
- Frameworks that attempt to create runtime caches in their working directory (e.g., Python `__pycache__`, Node.js `.npm`, HuggingFace model caches, font caches) crash on startup with:
  `[Errno 30] Read-only file system` or `EROFS: read-only file system`.
- You must configure your application to redirect all scratch directories, temporary downloads, and working caches to `/tmp`.

```dockerfile
# Safe container pattern: redirect caches to /tmp
ENV TMPDIR=/tmp \
    XDG_CACHE_HOME=/tmp/.cache \
    HF_HOME=/tmp/huggingface \
    NUMBA_CACHE_DIR=/tmp/numba
```

---

## 2. Ephemeral Storage (`/tmp`) Sizing & Encryption

The `/tmp` directory is the **only writable location** in the Lambda execution environment.

### Storage Quotas
- **Default Quota**: 512 MiB.
- **Configurable Range**: **512 MiB to 10,240 MiB (10 GiB)** in 1 MiB increments.
- **Cost**: The first 512 MiB is free; storage above 512 MiB is billed at $0.0000000309 per GB-second.

```bash
# Expand ephemeral storage to 4096 MiB (4 GiB)
aws lambda update-function-configuration \
  --function-name data-transformer \
  --ephemeral-storage '{"Size": 4096}'
```

### Security & Encryption of `/tmp`
- Data written to `/tmp` is encrypted at rest using an AWS-managed key by default.
- You can optionally configure an AWS KMS customer-managed key (CMK) for regulatory compliance.
- **Re-use Warning**: Because warm execution environments are reused across multiple invocations of the same function, **data written to `/tmp` persists between invocations on the same worker**. Application code must clean up sensitive tokens or temporary customer files in a `finally` block to prevent cross-invocation data leaks.

---

## 3. Running as a Non-Root User

Running containers as the `root` user violates security compliance frameworks (SOC 2, ISO 27001, CIS AWS Foundations Benchmark).

In Lambda, running as non-root requires attention to file permissions:

```dockerfile
FROM public.ecr.aws/lambda/python:3.13

# Create application directory
WORKDIR /var/task

# Copy files
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt --target /var/task
COPY app.py .

# Create non-root user with UID 10001
RUN useradd -u 10001 -m lambdauser && \
    chown -R lambdauser:lambdauser /var/task && \
    chmod -R 755 /var/task

# Switch to non-root
USER 10001

CMD ["app.handler"]
```

> [!IMPORTANT] Permission Pitfall
> If container code or libraries have restrictive file permissions (e.g. `chmod 700 /var/task/app.py`), the non-root user will fail to load the module, triggering `Runtime.ImportModuleError: Permission denied`. Always ensure files under `/var/task` have read permissions (`chmod -R 755 /var/task`).

---

## 4. VPC Networking with AWS Hyperplane ENIs

When a Lambda function requires access to private resources (Amazon RDS, Amazon ElastiCache, internal ALBs, or private EKS services), it must be attached to an Amazon VPC.

### Legacy vs. Modern VPC Architecture
- **Legacy Architecture (Pre-2019)**: Lambda attached an Elastic Network Interface (ENI) directly inside the customer subnet for each concurrent function instance, causing **10 to 30 second cold-start delays** and exhausting private subnet IP addresses.
- **Modern Hyperplane Architecture**: Lambda creates **shared, dual-purpose Elastic Network Interfaces** per subnet/security-group pair during initial deployment:

```mermaid
flowchart LR
    L1["Lambda MicroVM 1"] -->|Local Virtual Link| HYP["AWS Hyperplane NAT"]
    L2["Lambda MicroVM 2"] -->|Local Virtual Link| HYP
    HYP -->|Dedicated ENI| VPC["Customer VPC Subnet (RDS / ElastiCache)"]
    
    style HYP fill:#bbf,stroke:#333,stroke-width:1px
    style VPC fill:#dfd,stroke:#333,stroke-width:1px
```

1. **Zero Cold-Start Penalty**: New execution environments connect to pre-existing Hyperplane ENIs in single-digit milliseconds.
2. **IP Address Efficiency**: Hundreds of concurrent Lambda executions share a small handful of ENIs (typically 1 per AZ/subnet).
3. **Internet Access Requires NAT**: Connecting a Lambda function to a VPC removes its default public internet gateway route. To reach external APIs or public ECR repositories from inside a VPC, the subnet route table **must route `0.0.0.0/0` through a NAT Gateway**, or traffic must route via VPC Endpoints (`com.amazonaws.region.ecr.api`, `com.amazonaws.region.ecr.dkr`, `com.amazonaws.region.s3`).

---

## 5. IAM Execution Role Least Privilege

Every Lambda function requires an **Execution Role** (`AssumeRole` for `lambda.amazonaws.com`).

### Essential Execution Policies
```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "CloudWatchLogs",
      "Effect": "Allow",
      "Action": [
        "logs:CreateLogStream",
        "logs:PutLogEvents"
      ],
      "Resource": "arn:aws:logs:eu-west-2:111122223333:log-group:/aws/lambda/orders-service:*"
    },
    {
      "Sid": "VPCAccess",
      "Effect": "Allow",
      "Action": [
        "ec2:CreateNetworkInterface",
        "ec2:DescribeNetworkInterfaces",
        "ec2:DeleteNetworkInterface",
        "ec2:AssignPrivateIpAddresses",
        "ec2:UnassignPrivateIpAddresses"
      ],
      "Resource": "*"
    }
  ]
}
```

> [!CAUTION] Never Grant ecr:GetAuthorizationToken to Function Handlers
> The Lambda control plane authenticates against ECR using your deployment credentials, not the function's execution role. The execution role needs permissions only for the downstream AWS resources the application handler touches (S3, DynamoDB, Secrets Manager).
