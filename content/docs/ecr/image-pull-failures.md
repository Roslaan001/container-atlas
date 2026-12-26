---
title: Understand and diagnose container image pulls on AWS
description: Follow an image from ECR repository and identity through network, encryption, manifest selection, and container startup.
sidebar:
  order: 2
  label: Image pulls and failures
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: intermediate
  environment: conceptual
  services: [ECR, ECS, EKS, Fargate]
  competencies:
    - ecr.basics.push-pull
    - ecr.diagnose.pull-failures
    - ecs.diagnose.image-pull
    - eks.diagnose.image-pull
    - security.images.pin
  references:
    - title: Pushing an image to an Amazon ECR private repository
      url: https://docs.aws.amazon.com/AmazonECR/latest/userguide/docker-push-ecr-image.html
    - title: Using Amazon ECR images with Amazon ECS
      url: https://docs.aws.amazon.com/AmazonECR/latest/userguide/ECR_on_ECS.html
    - title: Amazon ECS task execution IAM role
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task_execution_IAM_role.html
    - title: Amazon EKS private registry authentication
      url: https://docs.aws.amazon.com/eks/latest/userguide/create-node-role.html
    - title: Amazon EKS Fargate Pod execution role
      url: https://docs.aws.amazon.com/eks/latest/userguide/pod-execution-role.html
    - title: Amazon ECR encryption at rest
      url: https://docs.aws.amazon.com/AmazonECR/latest/userguide/encryption-at-rest.html
    - title: Lambda container image permissions
      url: https://docs.aws.amazon.com/lambda/latest/dg/images-create.html
    - title: Amazon ECR VPC endpoints
      url: https://docs.aws.amazon.com/AmazonECR/latest/userguide/vpc-endpoints.html
    - title: OCI image index specification
      url: https://github.com/opencontainers/image-spec/blob/main/image-index.md
  known_limitations:
    - Conceptual troubleshooting guide reviewed against AWS documentation; runtime evidence comes from the linked AWS-verified lab and incident.
---

An image pull is a chain of checks. The registry must contain the requested image, the runtime must request it with the right identity, network paths must reach ECR and its image layers, ECR must be able to use its grants when a repository uses KMS encryption, and the image must contain a platform variant the runtime can start.

## Push once, refer to the artifact precisely

An image tag is a readable reference that can move when the repository allows tag overwrites. A digest identifies an image manifest or image index by its content. A reliable release flow builds an image, pushes it to the intended repository, confirms the resulting digest, and deploys that digest when the exact tested artifact must be preserved.

For release tags, enable repository tag immutability so publishing a second image cannot silently move an existing version label. A digest still provides the clearest reference to the exact artifact. The [immutable ECR image lab](/ecr/immutable-image-lab/) demonstrates both safeguards.

The AWS CLI can issue a short-lived registry login password. The identity used for that login needs permission to obtain the authorization token and push layers and manifests to the repository. The runtime uses its own configured pull identity.

## Identify the runtime identity

The component that pulls the image needs access before the application starts:

| Runtime | Pull identity to investigate |
|---|---|
| ECS on Fargate or ECS Managed Instances | The task execution role. Check the repository policy as well, especially for cross-account pulls. |
| ECS on EC2 that you manage | The ECS container instance role for a private ECR pull, and any applicable repository policy. |
| EKS on EC2 | The node role or the image credential mechanism configured for the workload. |
| EKS on Fargate | The Pod execution role attached to the Fargate profile. |
| Lambda container image | The permissions that allow Lambda to retrieve the image from ECR, including repository policy permissions for cross-account access. |

Check the exact repository and account, the Region, and whether the image reference is a tag or digest. The ECS task role and EKS Pod Identity give application code permissions once it runs.

## Follow access failures in order

When a platform reports a pull failure, investigate these gates in order:

1. **Name and location:** Does the account, Region, repository, tag, or digest identify an image that exists?
2. **Registry authorization:** Can the platform identity obtain an ECR authorization token and download the manifest and layers? Check identity and repository policies, including cross-account policy.
3. **Network path:** Can the runtime reach the ECR API and registry endpoints, and can it retrieve layers from S3? For ECS on Fargate platform `1.4.0` or later, a private endpoint path uses both ECR interface endpoints and the S3 gateway endpoint. Check private DNS, endpoint security groups, and the route table for the S3 endpoint.
4. **Encryption:** If the repository uses KMS encryption, check whether its key is enabled and whether ECR’s repository grants are still in place. ECR uses those grants to decrypt image data when it serves a pull. Check KMS events in CloudTrail when the error points to the key.
5. **Platform match:** Does the manifest or image index contain a variant compatible with the node or runtime architecture and operating system?

Treat the first failing gate as the likely cause. A timeout points toward connectivity; an authorization or access-denied response points toward policy or key access; a missing manifest points toward the image reference; an executable-format error happens after image retrieval and points toward the image contents or platform selection.

## Separate a pull failure from a startup failure

In ECS, read the task stop code, stopped reason, and container reason together. In EKS, read Pod events for `ErrImagePull` or `ImagePullBackOff`. A backoff state reports repeated pull attempts; use the preceding event message to find the rejected gate. If the image was pulled successfully and the process then exits, continue with the [container failure diagnosis guide](/foundations/diagnose-container-failures/).

Do not repeatedly restart the workload while changing several policies at once. Capture the full image reference, platform event, runtime identity, and relevant CloudTrail or network evidence first; then verify one targeted correction with a new attempt.

## AWS evidence drill

Before opening the hints in [Migration day: three services won't start](/incidents/image-pull-failures/), classify each task from its stopped reason: network timeout, missing permission, or unresolved image reference. For a KMS-encrypted repository, use the [ECR encryption documentation](https://docs.aws.amazon.com/AmazonECR/latest/userguide/encryption-at-rest.html) to identify which key and grants you would check.

For each case, record the failed gate, the exact phrase that identifies it, which identity or resource owns the fix, and one verification step. Your diagnosis is complete when it separates `StatusCode: 0` with a timeout, `AccessDeniedException` on `ecr:GetAuthorizationToken`, and a missing manifest.

<details>
<summary>Check the answer after you investigate</summary>

`catalog` failed before ECR could answer: its private subnet had no path to the ECR endpoint. `orders` reached ECR, which denied `ecr:GetAuthorizationToken` to the task execution role. `payments` authenticated but referenced a tag that had not been pushed. Fix the first failing gate in each case and verify it with a new task attempt.

</details>

For hands-on reinforcement, use the [immutable ECR image lab](/ecr/immutable-image-lab/) and compare its missing-tag failure with the platform evidence from the drill.
