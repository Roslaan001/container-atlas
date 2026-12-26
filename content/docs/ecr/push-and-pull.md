---
title: Push and pull a container image with Amazon ECR
description: Follow a container image from a local build into a private Amazon ECR repository, and identify which identity needs push and runtime pull access.
sidebar:
  order: 1
atlas:
  type: lesson
  services: [ECR, ECS]
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: beginner
  environment: conceptual
  competencies:
    - ecr.basics.push-pull
    - ecr.access.pull-permissions
  references:
    - title: Pushing a Docker image to an Amazon ECR private repository
      url: https://docs.aws.amazon.com/AmazonECR/latest/userguide/docker-push-ecr-image.html
    - title: Private registry authentication for Amazon ECR
      url: https://docs.aws.amazon.com/AmazonECR/latest/userguide/registry_auth.html
    - title: Amazon ECS task execution IAM role
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task_execution_IAM_role.html
  known_limitations:
    - Commands are instructional examples and have not been run as part of this page review. Use a disposable repository and follow the linked lab for a verified AWS exercise.
---

## Learning objectives

- Explain how a locally built image is named and stored in a private ECR repository.
- Authenticate a local container client to ECR and identify the permissions needed to publish an image.
- Explain why ECS uses its task execution role to pull an image rather than a developer's local credentials.
- Resolve a human-readable tag to the digest that identifies the published image content.

## The image path

```text
source and Dockerfile → local image → ECR repository and manifest → ECS task execution role pulls image → running task
```

ECR stores OCI-compatible image manifests and layers. The registry URI (`<account-id>.dkr.ecr.<region>.amazonaws.com`) identifies the AWS account and Region, and appending `/<repository>` forms the repository URI. A tag is a readable reference to a manifest and can move if the repository allows overwrites; a digest identifies the manifest content. Read [image layers and digests](/foundations/images-layers-platforms/) before treating a tag as a release identity.

## Publish from a local development environment

These commands are a template. Replace the Region, repository, and local image name with values from your own disposable environment. They create AWS resources and can incur ECR storage charges; the [immutable-image lab](/ecr/immutable-image-lab/) provides a scoped repository and cleanup scripts.

```bash
export AWS_REGION=eu-west-2
REPOSITORY=atlas-demo
LOCAL_IMAGE=web:dev

aws sts get-caller-identity
aws ecr create-repository --repository-name "$REPOSITORY" --region "$AWS_REGION"
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
REGISTRY="$ACCOUNT_ID.dkr.ecr.$AWS_REGION.amazonaws.com"

aws ecr get-login-password --region "$AWS_REGION" |
  docker login --username AWS --password-stdin "$REGISTRY"
docker tag "$LOCAL_IMAGE" "$REGISTRY/$REPOSITORY:dev"
docker push "$REGISTRY/$REPOSITORY:dev"
aws ecr describe-images --repository-name "$REPOSITORY" --region "$AWS_REGION" \
  --query 'imageDetails[].[imageTags,imageDigest]' --output table
```

`aws ecr get-login-password` returns a short-lived token. The identity used to request that token also needs the repository permissions for the requested operation. A successful `docker login` proves authentication worked; it does not prove that the repository name, Region, image tag, or later ECS pull identity is correct.

Expected verification is an ECR image description containing the tag you pushed and a `sha256:` digest. Account IDs, digest values, and table formatting vary, so do not copy example output as evidence from your account.

## Push permissions and runtime pull permissions are different

| Action | Identity that needs access | Typical reason |
|---|---|---|
| Create a repository or push from a workstation/CI job | The IAM identity used by that command | Obtain an ECR token and upload image layers and manifests |
| Pull a private image when ECS starts a task | The task execution role in the task definition | ECS retrieves the image before the application container starts |
| Call AWS APIs from application code after startup | The task role, only if required | Runtime application permissions such as reading a specific object |

Do not place a developer access key or the task execution role's credentials inside the image. Do not give an application task role image-push permissions unless the running application has a specific, justified need to publish images.

## Troubleshooting and safety

- **`no basic auth credentials` or authorization denied:** refresh the ECR login token for the correct Region, then check the caller's identity policy and repository policy.
- **Repository or image not found:** confirm account, Region, repository name, and tag or digest. ECR registries are Region-specific.
- **Local push succeeds but ECS cannot pull:** investigate the task execution role, cross-account repository policy if applicable, KMS key policy for customer-managed encryption, and the task's network route to ECR and image layers. See [ECR image pull failures](/ecr/image-pull-failures/).
- **Image is larger or slower to pull than expected:** inspect layers and rebuild with a small context and an appropriate multi-stage Dockerfile.

Delete disposable repositories after exercises (for example, `aws ecr delete-repository --repository-name "$REPOSITORY" --region "$AWS_REGION" --force`). An image left in ECR can continue to incur storage charges; lifecycle policies are useful for managed retention, but they are not a substitute for verifying that a lab repository was removed.

## Further reading

- [Amazon ECR private registry authentication](https://docs.aws.amazon.com/AmazonECR/latest/userguide/registry_auth.html)
- [Pushing a Docker image to an Amazon ECR private repository](https://docs.aws.amazon.com/AmazonECR/latest/userguide/docker-push-ecr-image.html)
- [ECS task execution role](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task_execution_IAM_role.html)
