---
title: Expire old images with ECR lifecycle policies
description: ECR keeps every image until you delete it. A lifecycle policy that keeps what you deploy and roll back to, measured with AWS's preview, and the common policy that deletes a release while keeping junk.
sidebar:
  order: 1
  label: Lifecycle policies
atlas:
  type: lesson
  services: [ECR]
  status: aws-verified
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-21
  level: intermediate
  environment: aws
  aws_region: eu-west-2
  tested_with:
    - Amazon ECR lifecycle policy preview
    - AWS CLI 2.41.2
    - Podman 6.2.0
  competencies:
    - ecr.lifecycle.policies
  references:
    - title: Automate the cleanup of images by using lifecycle policies in Amazon ECR
      url: https://docs.aws.amazon.com/AmazonECR/latest/userguide/LifecyclePolicies.html
    - title: Amazon ECR pricing
      url: https://aws.amazon.com/ecr/pricing/
  known_limitations:
    - The tables come from the lifecycle policy preview. We also applied the first policy for real on 2026-11-21 (evidence/ecr-lifecycle/apply.sh) - ECR expired exactly the six images the preview listed, 98 minutes after the policy was set, and CloudTrail recorded it as a PolicyExecutionEvent. AWS says it can take up to 24 hours.
    - The storage cost example is arithmetic from the pricing page, not a measured bill.
---

Amazon ECR keeps every image you push until you delete it. Every CI build adds one, and storage costs **US$0.10 per GB-month** ([pricing](https://aws.amazon.com/ecr/pricing/)), so a busy repository's bill only grows. A **lifecycle policy** expires images automatically, by count or by age. Written carelessly, it also deletes the image you'd roll back to.

## Why it adds up

As an illustration, not a measured bill: a CI pipeline that pushes ten builds a working day, each adding 300 MB of new layers, adds about 66 GB a month. That's US$6.60 more on every month's bill than the month before, and after a year about US$79 a month for images nobody will run again. (ECR stores layers that images share only once, so how much each build adds depends on how much of the image changes.)

## The repository we tested

We pushed eleven tiny images to a test repository in eu-west-2, in this order, oldest first:

| Pushed | Tag |
|---|---|
| 1 to 3 | `v1`, `v2`, `v3` (releases) |
| 4 | `pr-101` (a pull-request build) |
| 5 | `v4` |
| 6 | `pr-102` |
| 7 | `v5` |
| 8 | untagged |
| 9 | `v6` |
| 10 | untagged |
| 11 | `pr-103` |

The two untagged images come from pushing `pr-103` three times: each new push moves the tag to the new image and leaves the previous one **untagged**. CI pipelines that reuse tags such as `latest` or a branch name create untagged images on every build.

## A policy that keeps what you need

Rules are evaluated by `rulePriority`, lowest first, and each image is handled by the first rule that selects it:

```json
{
  "rules": [
    {
      "rulePriority": 1,
      "description": "Untagged: keep the newest 1",
      "selection": { "tagStatus": "untagged", "countType": "imageCountMoreThan", "countNumber": 1 },
      "action": { "type": "expire" }
    },
    {
      "rulePriority": 2,
      "description": "PR builds: keep the newest 1",
      "selection": { "tagStatus": "tagged", "tagPrefixList": ["pr-"], "countType": "imageCountMoreThan", "countNumber": 1 },
      "action": { "type": "expire" }
    },
    {
      "rulePriority": 3,
      "description": "Releases: keep the newest 3",
      "selection": { "tagStatus": "tagged", "tagPrefixList": ["v"], "countType": "imageCountMoreThan", "countNumber": 3 },
      "action": { "type": "expire" }
    }
  ]
}
```

AWS's preview said it would expire six images:

| Image | Rule | Kept? |
|---|---|---|
| `v1`, `v2`, `v3` | 3 | Expired: older than the three newest releases |
| `pr-101`, `pr-102` | 2 | Expired: older than the newest PR build |
| The older untagged image | 1 | Expired |
| `v4`, `v5`, `v6`, `pr-103`, the newer untagged image | | **Kept** |

The three newest releases stay, so you can roll back two versions.

## The policy that looks simpler

A common first attempt is a single rule: keep the newest five images, whatever they are.

```json
{ "rules": [ { "rulePriority": 1, "description": "Keep the newest 5 images",
  "selection": { "tagStatus": "any", "countType": "imageCountMoreThan", "countNumber": 5 },
  "action": { "type": "expire" } } ] }
```

The preview expired `v1`, `v2`, `v3`, `pr-101`, **`v4`** and `pr-102`, and **kept** `v5`, `v6`, `pr-103` and **both untagged images**. With only two releases left, you can roll back one version, while the repository keeps two images nothing refers to. The rule counts images, not what they're for, so whatever happened to be pushed recently wins.

**Separate rules by what the image is for**: untagged leftovers, short-lived builds, and releases you might deploy or roll back to.

## Two more things lifecycle policies don't know

- **What's running.** ECR doesn't know that a service runs `v2`. If a policy expires it, the running tasks are fine, but the next task that starts (a deployment, scaling out, or replacing a failed task) can't pull the image. That's [Migration day: three services won't start](/incidents/image-pull-failures/)'s `CannotPullContainerError`. Keep at least as many releases as you might still be running, and deploy by digest from [immutable tags](/practices/ecr-immutable-tags/), so you can see exactly which images are in use.
- **When it will act.** Once applied, a policy expires matching images within 24 hours, not immediately ([lifecycle policies](https://docs.aws.amazon.com/AmazonECR/latest/userguide/LifecyclePolicies.html)).

## Preview before you apply

Always preview a policy on the real repository first. It shows what would be expired and deletes nothing:

```bash
aws ecr start-lifecycle-policy-preview --repository-name my-app --lifecycle-policy-text file://policy.json
aws ecr get-lifecycle-policy-preview --repository-name my-app \
  --query 'previewResults[].[imageTags[0] || `(untagged)`, appliedRulePriority]' --output text
```

When the list is what you expect, apply it:

```bash
aws ecr put-lifecycle-policy --repository-name my-app --lifecycle-policy-text file://policy.json
```

To find repositories with no policy at all:

```bash
for r in $(aws ecr describe-repositories --query 'repositories[].repositoryName' --output text); do
  aws ecr get-lifecycle-policy --repository-name "$r" >/dev/null 2>&1 || echo "no lifecycle policy: $r"
done
```

The test is in the repository at `evidence/ecr-lifecycle/reproduce.sh`, with its output from two runs in `run-2026-11-21.log` and `run-2026-11-21-2.log` (they differ only in image sizes, by a byte or two). It costs under one US cent and deletes the test repository at the end.
