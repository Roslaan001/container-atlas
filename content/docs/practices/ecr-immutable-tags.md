---
title: Make image tags immutable, and deploy by digest
description: AWS lets you stop ECR tags from being overwritten. Why that matters, what we saw when a tag didn't mean what it said, and how to check every repository.
atlas:
  type: practice
  services: [ECR]
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: beginner
  environment: aws
  aws_region: eu-west-2
  tested_with:
    - Amazon ECR Public (public.ecr.aws/nginx/nginx), inspected with skopeo
    - Amazon ECR private repositories with IMMUTABLE and IMMUTABLE_WITH_EXCLUSION, pushed with Podman 6.2.0 and the AWS CLI 2.41.2
  competencies:
    - foundations.images.layers
    - security.images.pin
  references:
    - title: Preventing image tags from being overwritten in Amazon ECR (AWS documentation)
      url: https://docs.aws.amazon.com/AmazonECR/latest/userguide/image-tag-mutability.html
    - title: Security Hub CSPM controls for Amazon ECR (ECR.2)
      url: https://docs.aws.amazon.com/securityhub/latest/userguide/ecr-controls.html
  assessment:
    mode: scenario
    objective: Choose an ECR release policy that prevents an already approved image from changing underneath a deployment.
    task: |
      Your team deploys production from the tag `orders:1.4.2`. A rebuild is pushed with that same tag, and a later task starts with different image contents. Explain how repository tag mutability and digest-based deployment change this risk, and identify what you would verify before rollout.
    acceptance_criteria:
      - Explain that a tag is a mutable reference unless the repository policy prevents overwriting it.
      - Choose immutable tags for release artifacts, accounting for any documented exclusions and pull-through-cache requirements.
      - Recommend recording and deploying the image digest when repeatable image identity matters.
      - Describe how to verify the digest in ECR and in the deployment configuration.
      - State that this written response is self-assessed and does not prove a deployment occurred.
    evidence: answer
    evaluation: self-assessed
  known_limitations:
    - The moving-tag example is from Amazon ECR Public, which private repository settings don't control. The immutability setting itself was tested on private repositories in eu-west-2 on 2026-11-21 (evidence/ecr-immutable-tags in the repository).
    - AWS immutability and Security Hub guidance was rechecked against current AWS documentation on 2026-12-26.
---

## AWS guidance

From the Amazon ECR User Guide, [Preventing image tags from being overwritten](https://docs.aws.amazon.com/AmazonECR/latest/userguide/image-tag-mutability.html):

- Turning on **tag immutability** for a repository stops image tags from being overwritten. Pushing an image with a tag that already exists then fails with `ImageTagAlreadyExistsException`.
- Immutability applies to **all tags** in the repository. You can add **exclusions**: wildcard patterns for tags that stay mutable, such as a `latest` or `dev-*` tag.
- AWS recommends keeping repositories **mutable** when they're used with **pull through cache**, so that ECR can update cached images.

AWS Security Hub checks this as control **[ECR.2] "ECR private repositories should have tag immutability configured"**. Its documented passing value is `IMMUTABLE`; don't assume a repository using `IMMUTABLE_WITH_EXCLUSION` satisfies the control, even when the exclusions are intentional.

## Why: a tag is only a label

A tag is a movable pointer to a manifest. With mutable tags, `orders-api:1.4.2` can mean one image on Monday and another on Tuesday, and every task that starts afterwards silently runs the new one.

While building the [ECS Express Mode lab](/ecs/express-first-deployment/), we saw what that looks like from the outside. On Amazon ECR Public, the tag `nginx:1.28-alpine` pointed at an image whose own metadata said `NGINX_VERSION=1.30.0`, and the running server answered as `nginx/1.30.0`. Whatever the reason, anyone who deployed `1.28-alpine` expecting nginx 1.28 didn't get it.

## What happens when you push an existing tag

We pushed a tag twice to two private repositories in eu-west-2, with Podman and with the ECR API:

| Repository setting | Second push of `1.0.0` | Second push of `latest` | Second push of `dev-42` |
|---|---|---|---|
| `IMMUTABLE` | Refused | Refused | |
| `IMMUTABLE_WITH_EXCLUSION`, excluding `latest` and `dev-*` | Refused | Accepted | Accepted |

The registry refused the push when it uploaded the manifest, after the layers:

```text
Error: Uploading manifest failed, … tag invalid: The image tag '1.0.0' already exists in the 'atlas-immutable'
repository and cannot be overwritten because the tag is immutable.
```

and the API refused it with `ImageTagAlreadyExistsException`. Where an excluded tag was pushed again, the tag moved to the new image and the old image stayed in the repository **untagged**. A lifecycle rule for untagged images cleans those up ([Expire old images with ECR lifecycle policies](/ecr/lifecycle-policies/)).

## How to apply

1. **Turn on tag immutability** on every private repository you deploy from, with exclusions only for tags that are meant to move.
2. **Deploy by digest.** Take the digest from the output of your push, and put `repository@sha256:…` in the task definition or pod spec. A digest can't be moved.
3. **Keep human-readable tags** (`1.4.2`, the Git commit) for people, and digests for machines.

## How to check

```bash
# Every private repository in the current Region, and its tag mutability
aws ecr describe-repositories \
  --query 'repositories[].[repositoryName,imageTagMutability]' --output table
```

Anything showing `MUTABLE` or `MUTABLE_WITH_EXCLUSION` that isn't a pull-through cache repository is a candidate for tightening. If you use `IMMUTABLE_WITH_EXCLUSION`, check how your Security Hub control evaluates that mode: ECR.2 documents `IMMUTABLE` as its passing value.

## Trade-offs

- **Workflows that reuse tags break.** A pipeline that always pushes `:latest` or `:staging` needs exclusions for those tags, or needs to change. That breakage is the point: it forces deployments to reference something specific.
- **Pull-through cache repositories** should stay mutable, as AWS recommends, so that cached upstream tags can update.
