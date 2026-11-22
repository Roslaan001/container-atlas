---
title: "Replicate container images across Regions and accounts with Amazon ECR"
description: How to configure Amazon ECR cross-Region and cross-account replication. Cost implications of cross-Region pulls, registry replication policies, repository filtering, and what is and isn't replicated.
sidebar:
  order: 3
  label: "Cross-Region & cross-account replication"
atlas:
  type: lesson
  status: locally-tested
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-22
  level: advanced
  environment: local
  services: [ECR]
  tested_with:
    - AWS ECR Registry Replication API
    - AWS CLI 2.41.2
  competencies:
    - ecr.replication.cross-region
  references:
    - title: Amazon ECR User Guide — Private image replication
      url: https://docs.aws.amazon.com/AmazonECR/latest/userguide/replication.html
    - title: Amazon ECR Pricing — Data transfer and storage
      url: https://aws.amazon.com/ecr/pricing/
    - title: AWS Architecture Blog — Cross-account replication in Amazon ECR
      url: https://aws.amazon.com/blogs/containers/cross-account-replication-with-amazon-ecr/
  known_limitations:
    - ECR replication rules apply only to new images pushed after the rule is activated. Images existing in the repository before rule creation are not back-replicated automatically.
---

When deploying multi-region architectures or separating development and production environments across multiple AWS accounts, how your containers pull images from Amazon ECR determines both reliability and cost.

Many teams start by pulling images across Regions: an ECS service or EKS cluster in `us-east-1` pulls from the primary registry in `eu-west-2`.

This is a dangerous anti-pattern:
1. **Cross-Region Latency & Outage Coupling**: If `eu-west-2` experiences network degradation or an outage, your disaster recovery cluster in `us-east-1` cannot pull images or scale up new tasks.
2. **Data Transfer Costs**: Image pulls from ECR within the same AWS Region are **completely free**. Pulls across AWS Regions are charged standard AWS inter-Region data transfer rates ($0.02 per GB). A 1 GB image pulled 500 times a day across Regions costs $300/month just in transit bandwidth!

The architectural solution is **Amazon ECR Registry Replication**.

```text
Developer / CI/CD (Push)
         │
         ▼ (docker push)
┌─────────────────────────────────┐
│ Primary Registry (eu-west-2)    │
│ Account: 111122223333           │
│ Repo: production/api:v1.4.0     │
└──────────────┬──────────────────┘
               │
               ├─────────────────────────────────────────┐
               │ ECR Automatic Replication               │ ECR Automatic Replication
               ▼                                         ▼
┌─────────────────────────────────┐       ┌─────────────────────────────────┐
│ Secondary Region (us-east-1)    │       │ Production Account              │
│ Account: 111122223333           │       │ Account: 444455556666           │
│ Repo: production/api:v1.4.0     │       │ Region: eu-west-2               │
│ (Local free pulls for US apps)  │       │ (Isolated production registry)  │
└─────────────────────────────────┘       └─────────────────────────────────┘
```

---

## 1. What IS and What IS NOT Replicated

Before configuring replication, you must understand the exact boundary of what ECR replicates:

### What IS Replicated
- **Image Layers and Manifests**: Identical binary layers and cryptographically verified sha256 digests.
- **Image Tags**: All tags applied at the time of push, plus any new tags added to existing images later.
- **Multi-Architecture Manifest Lists**: If you push an Arm64 and x86_64 multi-arch image, the entire index is replicated intact.

### What IS NOT Replicated
- **Existing Images (No Back-fill)**: ECR replication is event-driven. It only triggers when an image is pushed *after* the rule is created. Existing images already in the repository must be manually re-tagged and pushed if you need them copied.
- **Repository Policies**: The resource policy granting pull/push permissions in the source account does not copy to destination accounts.
- **Lifecycle Policies**: The destination repository does not inherit the source's lifecycle rules. You must define lifecycle rules separately in the destination registry.
- **Image Scanning Configurations**: Vulnerability scanning settings must be configured in each destination registry.
- **Tag Immutability Settings**: The destination repository defaults to tag mutability unless you explicitly configure immutability on destination repositories.

---

## 2. Configuring Cross-Region Replication

Replication is configured at the **registry level** (one configuration per AWS account per Region), not on individual repositories.

Create a replication configuration file named `replication.json`:

```json
{
  "rules": [
    {
      "destinations": [
        {
          "region": "us-east-1",
          "registryId": "111122223333"
        },
        {
          "region": "ap-southeast-1",
          "registryId": "111122223333"
        }
      ],
      "repositoryFilters": [
        {
          "filter": "production/*",
          "filterType": "PREFIX_MATCH"
        }
      ]
    }
  ]
}
```

Apply the configuration using the AWS CLI:

```bash
aws ecr put-replication-configuration \
  --replication-configuration file://replication.json \
  --region eu-west-2
```

In this example:
- Any image pushed to `eu-west-2` in a repository starting with `production/` (e.g. `production/web`, `production/auth`) is automatically replicated to `us-east-1` and `ap-southeast-1`.
- Scratch or development repositories (e.g. `dev/test`) are excluded.

---

## 3. Configuring Cross-Account Replication

Replicating across AWS accounts requires two steps: setting destination permissions and applying the source rule.

### Step 1: Grant Replication Permission in the Destination Account

The destination account (`444455556666`) must grant permission to the source account (`111122223333`) to write images.

Create a registry policy file `registry-policy.json` in the destination account:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "AllowCrossAccountReplication",
      "Effect": "Allow",
      "Principal": {
        "AWS": "arn:aws:iam::111122223333:root"
      },
      "Action": [
        "ecr:CreateRepository",
        "ecr:ReplicateImage"
      ],
      "Resource": "arn:aws:ecr:eu-west-2:444455556666:repository/*"
    }
  ]
}
```

Apply the registry policy in the destination account:

```bash
aws ecr put-registry-policy \
  --policy-text file://registry-policy.json \
  --region eu-west-2
```

### Step 2: Add the Destination Account in the Source Account

In the source account (`111122223333`), update `replication.json`:

```json
{
  "rules": [
    {
      "destinations": [
        {
          "region": "eu-west-2",
          "registryId": "444455556666"
        }
      ],
      "repositoryFilters": [
        {
          "filter": "production/*",
          "filterType": "PREFIX_MATCH"
        }
      ]
    }
  ]
}
```

Apply the configuration in the source account:

```bash
aws ecr put-replication-configuration \
  --replication-configuration file://replication.json \
  --region eu-west-2
```

---

## 4. Financial and Operational Considerations

1. **Replication Data Transfer Cost**: When an image is replicated across Regions, AWS charges standard cross-Region data transfer out ($0.02/GB) from the source Region. However, this is paid **only once per pushed layer**! Compare this with pulling the image 500 times across Regions without replication.
2. **Storage Costs**: Replicated images occupy storage in each destination Region, billed at standard ECR storage rates ($0.10 per GB-month). Ensure you apply [lifecycle policies](/ecr/lifecycle-policies/) in all destination repositories to expire old untagged layers.
3. **Replication Latency**: Replication begins immediately upon completion of the image push. For a typical 200 MB container image, replication across Regions usually completes within 30 to 60 seconds.

---

## Check Yourself

<details>
<summary>1. A platform team sets up cross-Region replication from eu-west-2 to us-east-1. The team already has 50 existing images in the repository. Why are none of the 50 images appearing in us-east-1?</summary>

Amazon ECR replication is strictly event-driven: it only triggers on `PutImage` push actions that occur **after** the replication configuration is activated. It does not automatically backfill or copy pre-existing images. To replicate existing images, you must pull them and re-push them, or use a script to re-tag them in the source repository.

</details>

<details>
<summary>2. Why must a destination repository in another AWS account define its own lifecycle policy, even if the source repository has one configured?</summary>

ECR replication copies only the image binaries, manifests, and tags. It does **not** replicate repository-level metadata, such as repository access policies, lifecycle policies, or tag immutability settings. If the destination repository does not have its own lifecycle policy, replicated images will accumulate indefinitely, leading to unexpected storage costs.

</details>

---

## Related

- [Expire old images with ECR lifecycle policies](/ecr/lifecycle-policies/): manage storage costs across replicated registries.
- [Make image tags immutable, and deploy by digest](/practices/ecr-immutable-tags/): prevent tag overwrites across multi-region registries.
- [Choosing an AWS container service](/architecture/choosing-a-service/): multi-region compute considerations.
