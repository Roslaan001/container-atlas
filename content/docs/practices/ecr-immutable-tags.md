---
title: Make image tags immutable, and deploy by digest
description: AWS lets you stop ECR tags from being overwritten. Why that matters, what we saw when a tag didn't mean what it said, and how to check every repository.
atlas:
  type: practice
  services: [ECR]
  status: draft
  last_reviewed: 2026-11-20
  level: beginner
  environment: aws
  aws_region: eu-west-2
  tested_with:
    - Amazon ECR Public (public.ecr.aws/nginx/nginx), inspected with skopeo
  competencies:
    - foundations.images.layers
    - security.images.pin
  references:
    - title: Preventing image tags from being overwritten in Amazon ECR (AWS documentation)
      url: https://docs.aws.amazon.com/AmazonECR/latest/userguide/image-tag-mutability.html
    - title: Security Hub CSPM controls for Amazon ECR (ECR.2)
      url: https://docs.aws.amazon.com/securityhub/latest/userguide/ecr-controls.html
  known_limitations:
    - The tag behaviour we observed was on a public repository on Amazon ECR Public, which ECR private repository settings don't control. It illustrates why a tag alone isn't a reliable reference; it is not a test of the tag immutability setting.
    - The AWS guidance was checked against the AWS page on the date above. The page stays in draft until a second person reviews it.
---

## AWS guidance

From the Amazon ECR User Guide, [Preventing image tags from being overwritten](https://docs.aws.amazon.com/AmazonECR/latest/userguide/image-tag-mutability.html):

- Turning on **tag immutability** for a repository stops image tags from being overwritten. Pushing an image with a tag that already exists then fails with `ImageTagAlreadyExistsException`.
- Immutability applies to **all tags** in the repository. You can add **exclusions**: wildcard patterns for tags that stay mutable, such as a `latest` or `dev-*` tag.
- AWS recommends keeping repositories **mutable** when they're used with **pull through cache**, so that ECR can update cached images.

AWS Security Hub checks this as control **[ECR.2] "ECR private repositories should have tag immutability configured"**.

## Why: a tag is only a label

A tag is a movable pointer to a manifest. With mutable tags, `orders-api:1.4.2` can mean one image on Monday and another on Tuesday, and every task that starts afterwards silently runs the new one.

While building the [ECS Express Mode lab](/ecs/express-first-deployment/), we saw what that looks like from the outside. On Amazon ECR Public, the tag `nginx:1.28-alpine` pointed at an image whose own metadata said `NGINX_VERSION=1.30.0`, and the running server answered as `nginx/1.30.0`. Whatever the reason, anyone who deployed `1.28-alpine` expecting nginx 1.28 didn't get it.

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

Anything showing `MUTABLE` that isn't a pull-through cache repository is a candidate. If you use AWS Security Hub, control ECR.2 reports the same thing across accounts.

## Trade-offs

- **Workflows that reuse tags break.** A pipeline that always pushes `:latest` or `:staging` needs exclusions for those tags, or needs to change. That breakage is the point: it forces deployments to reference something specific.
- **Pull-through cache repositories** should stay mutable, as AWS recommends, so that cached upstream tags can update.
