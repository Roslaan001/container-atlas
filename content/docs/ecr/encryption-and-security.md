---
title: "Amazon ECR encryption & repository security: KMS CMK, DSSE, and cross-account policies"
description: Master security and encryption in Amazon Elastic Container Registry (ECR). Learn how to configure KMS customer-managed keys (CMK), dual-layer server-side encryption (DSSE-KMS), author repository resource policies, and resolve cross-account KMS decryption permissions.
sidebar:
  order: 4
  label: "Encryption & Security"
atlas:
  type: lesson
  status: locally-tested
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-23
  level: intermediate
  environment: local
  services: [ECR]
  tested_with:
    - AWS CLI 2.41.2
    - AWS KMS API
  competencies:
    - ecr.security.encryption
    - ecr.access.pull-permissions
  references:
    - title: Encryption at rest in Amazon ECR
      url: https://docs.aws.amazon.com/AmazonECR/latest/userguide/encryption-at-rest.html
    - title: Amazon ECR repository policies
      url: https://docs.aws.amazon.com/AmazonECR/latest/userguide/repository-policies.html
    - title: Cross-account Amazon ECR access
      url: https://docs.aws.amazon.com/AmazonECR/latest/userguide/repository-policy-examples.html
---

Container images stored in Amazon Elastic Container Registry (ECR) frequently contain proprietary application binaries, embedded configuration, and intellectual property.

Securing an ECR repository requires properly configuring **encryption at rest**, defining **repository resource-based policies**, and ensuring **cross-account KMS key delegation**.

---

## 1. Encryption at Rest: AES256 vs. KMS vs. DSSE-KMS

Amazon ECR supports three distinct server-side encryption configurations at repository creation:

```mermaid
flowchart TD
    subgraph S1 ["1. AES256 (Default)"]
        S3Key["Amazon S3-Managed Key\n(Transparent server-side encryption)"]
        Note1["Free · No access audit · AWS controls key lifecycle"]
    end

    subgraph S2 ["2. KMS (Customer Managed Key)"]
        KMSKey["AWS KMS CMK (Customer Managed Key)\n(Envelope encryption with KMS audit trail)"]
        Note2["CloudTrail key audit · Key rotation · Requires kms:Decrypt"]
    end

    subgraph S3 ["3. KMS_DSSE (Dual-Layer Encryption)"]
        DSSEKey["Dual-Layer Server-Side Encryption\n(Two independent encryption layers using KMS)"]
        Note3["Fulfills stringent defense & regulatory compliance"]
    end
```

| Encryption Type | Setting Value | Key Management | CloudTrail Audit | Performance / Cost |
| :--- | :--- | :--- | :--- | :--- |
| **AWS-Managed (Default)** | `AES256` | AWS-owned S3 master keys | Registry API calls only | Free of charge |
| **KMS Customer-Managed** | `KMS` | Customer creates and owns KMS key | Every image pull generates a KMS Decrypt event | $1/month per key + $0.03 per 10k KMS requests |
| **Dual-Layer KMS** | `KMS_DSSE` | Two independent encryption layers | Audited dual-layer key operations | Premium regulatory defense |

```bash
# Create an ECR repository encrypted with a customer-managed KMS key
aws ecr create-repository \
  --repository-name payment-service \
  --encryption-configuration encryptionType=KMS,kmsKey=arn:aws:kms:eu-west-2:111122223333:key/a1b2c3d4-...
```

> [!WARNING] Immutable Encryption Setting
> You **cannot change the encryption configuration** of an ECR repository after creation. If a repository was created with `AES256` and compliance mandates `KMS`, you must create a new repository and replicate or re-push your images.

---

## 2. The Cross-Account KMS Decryption Pitfall

When deploying containers in a **multi-account AWS architecture** (e.g. shared "Tooling / Shared Services" account storing container images, with separate "Staging" and "Production" workload accounts):

```mermaid
sequenceDiagram
    autonumber
    participant ECS as ECS Task (Prod Account 222233334444)
    participant ECR as ECR Repository (Shared Account 111122223333)
    participant KMS as AWS KMS CMK (Shared Account 111122223333)

    ECS->>ECR: 1. ecr:BatchGetImage & GetDownloadUrlForLayer
    ECR-->>ECS: 2. Return S3 presigned URL for encrypted layer
    ECS->>KMS: 3. kms:Decrypt layer payload
    alt KMS Key Policy Missing Prod Account Grant
        KMS-->>ECS: 4. AccessDeniedException: User not authorized to perform kms:Decrypt
        Note over ECS: Container Launch Fails: CannotPullContainerError
    else KMS Key Policy Grants kms:Decrypt
        KMS-->>ECS: 4. Return plaintext data key
        Note over ECS: Container Starts Successfully
    end
```

### Why Repository Policies Are Not Enough
Granting `ecr:BatchGetImage` on the repository policy allows the worker account to fetch the image metadata from ECR. 

However, because the layer blobs in S3 are encrypted with the shared account's KMS key, **the container runtime (ECS Task Execution Role or EKS Node Role) must directly invoke `kms:Decrypt` against the KMS service**.

If the KMS key policy does not explicitly delegate access to the external account, the pull fails with:
```text
CannotPullContainerError: AccessDeniedException: User: arn:aws:sts::222233334444:assumed-role/ecsTaskExecutionRole/... 
is not authorized to perform: kms:Decrypt on resource: arn:aws:kms:eu-west-2:111122223333:key/...
```

---

## 3. Authoring Cross-Account Policies

To establish clean cross-account image pulling, you must configure two separate policies:

### Policy 1: ECR Repository Resource-Based Policy
Attach this policy to the ECR repository in the **Shared Services Account (111122223333)**:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "AllowWorkloadAccountsPull",
      "Effect": "Allow",
      "Principal": {
        "AWS": "arn:aws:iam::222233334444:root"
      },
      "Action": [
        "ecr:BatchCheckLayerAvailability",
        "ecr:BatchGetImage",
        "ecr:GetDownloadUrlForLayer"
      ]
    }
  ]
}
```

> [!TIP] Scaling to AWS Organizations
> Instead of listing individual account IDs, use the condition `"StringEquals": { "aws:PrincipalOrgID": "o-abcdef1234" }` to grant pull access to all accounts in your AWS Organization automatically.

---

### Policy 2: KMS Key Policy
Add this statement to the KMS Key Policy in the **Shared Services Account (111122223333)**:

```json
{
  "Sid": "AllowWorkloadAccountsDecrypt",
  "Effect": "Allow",
  "Principal": {
    "AWS": "arn:aws:iam::222233334444:role/ecsTaskExecutionRole"
  },
  "Action": [
    "kms:Decrypt",
    "kms:DescribeKey",
    "kms:CreateGrant"
  ],
  "Resource": "*"
}
```

And in the **Workload Account (222233334444)**, ensure the `ecsTaskExecutionRole` IAM policy allows `kms:Decrypt` against the target KMS key ARN.

---

## 4. Repository Security Best Practices

1. **Enforce Tag Immutability**: Always enable `imageTagMutability: IMMUTABLE` to prevent production tags (such as `v1.2.0`) from being overwritten by subsequent builds.
2. **KMS Key Rotation**: If using customer-managed keys, enable automated annual rotation (`aws kms enable-key-rotation --key-id <KeyId>`). ECR transparently handles decrypting images encrypted under older versions of the rotated key.
3. **Private Subnet Access**: In private VPC subnets, configure VPC Endpoints for both ECR (`com.amazonaws.region.ecr.api` and `com.amazonaws.region.ecr.dkr`) and KMS (`com.amazonaws.region.kms`) to ensure decryption calls never traverse public NAT gateways.
