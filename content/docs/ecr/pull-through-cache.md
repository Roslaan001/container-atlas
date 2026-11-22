---
title: "Caching upstream images with Amazon ECR pull-through cache"
description: How to configure Amazon ECR pull-through cache rules for Docker Hub, ECR Public, Quay, and GitHub Container Registry. Eliminating rate limits, surviving upstream outages, and pulling public images through private VPC endpoints.
sidebar:
  order: 4
  label: "Pull-through cache rules"
atlas:
  type: lesson
  status: locally-tested
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-22
  level: advanced
  environment: local
  services: [ECR]
  tested_with:
    - Amazon ECR Pull-Through Cache API
    - AWS CLI 2.41.2
  competencies:
    - ecr.cache.pull-through
  references:
    - title: Amazon ECR User Guide — Pull through cache rules
      url: https://docs.aws.amazon.com/AmazonECR/latest/userguide/pull-through-cache.html
    - title: AWS Containers Blog — Announcing pull through cache for Amazon ECR
      url: https://aws.amazon.com/blogs/containers/announcing-pull-through-cache-repositories-for-amazon-elastic-container-registry/
    - title: Docker Hub — Rate limiting documentation
      url: https://docs.docker.com/docker-hub/download-rate-limit/
  known_limitations:
    - Upstream credential authentication (such as Docker Hub personal access tokens) requires storing credentials in AWS Secrets Manager using the secret prefix ecr-pullthroughcache/.
---

When ECS tasks, EKS worker nodes, or CI/CD build pipelines pull base images directly from public registries like Docker Hub or Quay, your production availability depends on a third-party network:

1. **Strict Rate Limiting**: Docker Hub imposes an anonymous rate limit of **100 pulls per 6 hours per IP address**. Because all tasks in your private subnets share the same NAT Gateway public IP, an EKS cluster scaling out 50 pods during a traffic spike will exhaust this limit in minutes, causing pods to crash with `toomanyrequests: You have reached your pull rate limit`.
2. **Third-Party Outages**: If Docker Hub or Quay suffers an outage, your autoscaling cannot launch new worker nodes, and pods will hang in `ImagePullBackOff`.
3. **NAT Gateway Costs**: Pulling gigabytes of public images through your AWS NAT Gateway incurs standard $0.045/GB data processing fees.
4. **Air-Gapped / Private Subnet Blocking**: Tasks running in completely private subnets without internet access or NAT gateways cannot pull from public registries at all.

The solution is **Amazon ECR Pull-Through Cache**.

```text
Without Pull-Through Cache (Fragile):
[ EKS Pod ] ──► [ NAT Gateway ] ──► [ Internet ] ──► [ Docker Hub (Rate Limits & Outages!) ]

With Amazon ECR Pull-Through Cache (Resilient):
[ EKS Pod ]
     │
     ▼ (pulls from private registry inside VPC)
┌────────────────────────────────────────────────────────┐
│ Amazon ECR Private Registry (eu-west-2)                │
│ Repo: <account>.dkr.ecr.eu-west-2.amazonaws.com/ecr-public/nginx:alpine
└───────────────────────────┬────────────────────────────┘
                            │
       ┌────────────────────┴────────────────────┐
       ▼ (Cache Hit: Image exists)               ▼ (Cache Miss: First pull only)
Direct VPC download.                      ECR pulls from upstream, saves to ECR,
Fast, free, zero rate limits.             and streams layers to your pod.
```

---

## 1. How Pull-Through Cache Works

When you configure a pull-through cache rule:
1. You define a **namespace prefix** (for example, `ecr-public` or `docker-hub`) and link it to an upstream public registry URL.
2. In your Kubernetes pod spec or ECS task definition, you change the image URI from the public registry to your own private ECR registry URL using that prefix:
   - Before: `public.ecr.aws/docker/library/python:3.13-alpine`
   - After: `111122223333.dkr.ecr.eu-west-2.amazonaws.com/ecr-public/docker/library/python:3.13-alpine`
3. **On First Pull (Cache Miss)**:
   - ECR intercepts the request.
   - It contacts the upstream public registry, downloads the manifest and image layers, and creates a new private repository in your account under `ecr-public/docker/library/python`.
   - It caches the layers permanently in your private registry and streams them to the pulling node.
4. **On Subsequent Pulls (Cache Hit)**:
   - The image is served directly from your private ECR registry inside the same AWS Region.
   - The pull is **free**, fast, uses internal AWS bandwidth, and works even if Docker Hub or the public registry is completely offline!

---

## 2. Supported Upstream Registries

Amazon ECR supports pull-through caching from major container registries:

| Registry Name | Upstream URL | Authentication Required? |
|---|---|---|
| **Amazon ECR Public** | `public.ecr.aws` | No (Native AWS integration) |
| **Kubernetes Registry** | `registry.k8s.io` | No |
| **Docker Hub** | `registry-1.docker.io` | **Yes** (Requires Docker Hub Personal Access Token) |
| **Quay.io** | `quay.io` | Optional |
| **GitHub Container Registry** | `ghcr.io` | Optional (Requires GitHub Personal Access Token) |
| **Microsoft Azure Container Registry** | `*.azurecr.io` | Yes |

---

## 3. Configuring Pull-Through Cache Rules

### Example 1: Caching Amazon ECR Public (No Credentials Needed)

Create a rule that maps the prefix `ecr-public` to `public.ecr.aws`:

```bash
aws ecr create-pull-through-cache-rule \
  --ecr-repository-prefix ecr-public \
  --upstream-registry-url public.ecr.aws \
  --region eu-west-2
```

Now, pull an image through your private cache:

```bash
# 1. Log in to your private ECR registry
aws ecr get-login-password --region eu-west-2 | docker login --username AWS --password-stdin 111122223333.dkr.ecr.eu-west-2.amazonaws.com

# 2. Pull the image through your private prefix
docker pull 111122223333.dkr.ecr.eu-west-2.amazonaws.com/ecr-public/docker/library/python:3.13-alpine
```

ECR automatically creates the repository `ecr-public/docker/library/python` in your AWS account and caches the image.

---

### Example 2: Caching Docker Hub (Authenticated with Secrets Manager)

To pull from Docker Hub, you must store your Docker Hub credentials in **AWS Secrets Manager**:

1. Create a secret in AWS Secrets Manager. The secret name **must** begin with the prefix `ecr-pullthroughcache/`:
   ```bash
   aws secretsmanager create-secret \
     --name ecr-pullthroughcache/docker-hub \
     --description "Docker Hub credentials for ECR pull-through cache" \
     --secret-string '{"username":"my-docker-user","accessToken":"dckr_pat_..."}' \
     --region eu-west-2
   ```

2. Create the pull-through cache rule referencing the secret's ARN:
   ```bash
   SECRET_ARN=$(aws secretsmanager describe-secret --secret-id ecr-pullthroughcache/docker-hub --query ARN --output text --region eu-west-2)

   aws ecr create-pull-through-cache-rule \
     --ecr-repository-prefix docker-hub \
     --upstream-registry-url registry-1.docker.io \
     --credential-arn $SECRET_ARN \
     --region eu-west-2
   ```

Now, pulling `111122223333.dkr.ecr.eu-west-2.amazonaws.com/docker-hub/library/nginx:alpine` uses your authenticated Docker Hub account, avoiding anonymous rate limits.

---

## 4. Automatic Cache Synchronization and Updates

What happens when an upstream tag changes (e.g. `python:3.13-alpine` is rebuilt upstream with security patches)?

- **Automatic Daily Sync**: Amazon ECR automatically checks the upstream registry **once every 24 hours** for cached images. If the upstream digest has changed, ECR pulls the new layers and updates the tag in your private registry.
- **On-Demand Validation**: If you pull an image tag that was checked more than 24 hours ago, ECR validates the digest against the upstream registry during the pull.

> [!TIP]
> Combine pull-through cache with [ECR Lifecycle Policies](/ecr/lifecycle-policies/)! Because pull-through cache creates real private repositories in your account, cached layers consume private ECR storage ($0.10/GB-month). Configure a lifecycle policy matching prefix `ecr-public/*` and `docker-hub/*` that expires untagged images or retains only the last 5 images.

---

## 5. Air-Gapped and Private Subnet Architecture

For highly secure VPCs that have **no Internet Gateway and no NAT Gateway**:
- Deploy an **AWS PrivateLink VPC Endpoint for Amazon ECR** (`com.amazonaws.<region>.ecr.dkr` and `com.amazonaws.<region>.ecr.api`).
- Deploy a gateway VPC endpoint for Amazon S3 (where ECR stores layers).
- Your worker nodes can now pull public container images (Docker Hub, Quay, ECR Public) **entirely over private AWS network interfaces**, with zero internet connectivity and zero NAT Gateway charges!

---

## Check Yourself

<details>
<summary>1. A company’s EKS cluster runs 30 nodes in private subnets with a single NAT gateway. Suddenly, pod deployments fail with "toomanyrequests: You have reached your pull rate limit". Why did this happen, and how does pull-through cache fix it?</summary>

All 30 nodes pull through the single NAT gateway, presenting the exact same public elastic IP address to Docker Hub. Under Docker Hub’s anonymous tier (100 pulls per 6 hours per IP), rolling deployments across 30 nodes quickly exhaust the shared IP quota. **ECR Pull-Through Cache** fixes this by caching the image layers in private ECR after the first pull; subsequent nodes pull directly from the private VPC registry, making zero external requests to Docker Hub.

</details>

<details>
<summary>2. Does ECR pull-through cache charge data transfer fees when an EKS worker node pulls a cached image?</summary>

**No.** Pulls from a private Amazon ECR repository by compute in the **same AWS Region** (ECS, EKS, Lambda, Fargate) are completely free. You only pay standard ECR storage fees ($0.10 per GB-month) for the cached layers.

</details>

---

## Related

- [Expire old images with ECR lifecycle policies](/ecr/lifecycle-policies/): manage cached image storage.
- [Private subnets and NAT gateways](/networking/private-subnets/): understand outbound traffic paths.
- [Moving to ECS: image pull failures](/incidents/image-pull-failures/): diagnosing private subnet registry access.
