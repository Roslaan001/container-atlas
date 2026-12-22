---
title: Security
description: Secure container workloads across images, identities, runtime controls, and deployment policy, with AWS and ROSA examples.
sidebar:
  order: 0
  label: Overview
atlas:
  type: meta
  status: draft
  last_reviewed: 2026-11-20
---

Container security on AWS is mostly about four things: **what's in the image**, **which image actually runs**, **what the running container is allowed to do**, and **what the platform around it is allowed to do**. These pages are spread across the site, next to the service they apply to; this overview collects them.

## Pages

| Page | What you'll learn |
|---|---|
| [Give containers secrets without baking them in](/security/secrets/) | Secrets Manager and Parameter Store with ECS: which role needs which permission, where the value appears, and what happens when it changes |
| [Run containers as a non-root user](/security/non-root/) | What changes for a Fargate task as a non-root user and with a read-only root filesystem |
| [Review platform roles and require IMDSv2 on container hosts](/security/platform-roles-and-imdsv2/) | Separate platform, node, execution, and workload roles; verify EC2 hosts require IMDSv2 |
| [SBOMs, provenance and container signatures](/security/supply-chain-integrity/) | Separate an image inventory, vulnerability analysis, build provenance, signature trust and deployment enforcement |

## Where each topic is taught

| Competency | Where it's taught |
|---|---|
| Scan images, and know what the scan misses | [Scan language packages, not just the OS](/practices/ecr-scan-language-packages/), [Lambda container image lab](/lambda/container-first-function/) |
| Make what you deploy unchangeable | [Make image tags immutable, and deploy by digest](/practices/ecr-immutable-tags/), [Lambda container image lab](/lambda/container-first-function/) |
| Verify a container release's inventory and signature | [SBOMs, provenance and container signatures](/security/supply-chain-integrity/), [Local verification exercise](/practices/supply-chain-verification/), [AWS ECR managed-signing practice](/practices/aws-ecr-managed-signing/) |
| Enforce image-signature policy at Kubernetes admission | [Local admission exercise](/practices/container-image-admission/); AWS Signer and EKS-specific enforcement are described in the [AWS verification guidance](https://docs.aws.amazon.com/eks/latest/userguide/image-verification.html) |
| Separate what a workload can do from what starts it | [Migration day: three services won't start](/incidents/image-pull-failures/) (an execution role with no ECR access), [Moving from Elastic Beanstalk to ECS](/elastic-beanstalk/moving-to-ecs/) |
| Review the roles a managed platform asks for | [Platform roles and IMDSv2](/security/platform-roles-and-imdsv2/), with role creation in the [Beanstalk Cluster](/elastic-beanstalk/cluster-first-environment/) and [Beanstalk Standard](/elastic-beanstalk/standard-first-environment/) labs |
| Require IMDSv2 on container hosts | [Platform roles and IMDSv2](/security/platform-roles-and-imdsv2/), verified in the [Beanstalk Standard lab](/elastic-beanstalk/standard-first-environment/) |
| Give containers secrets without baking them in | [Secrets for containers](/security/secrets/) |
| Run containers as a non-root user | [Non-root containers](/security/non-root/) |

## Admission and network enforcement

The local supply-chain exercise verifies a signed release statement; it does not enforce image trust at deployment. For hands-on admission and network-policy behavior on ROSA, use the [SCC remediation and OVN-Kubernetes NetworkPolicy lab](/rosa/scc-and-networkpolicy-lab/). It reproduces a restricted-v2 rejection, deploys a compliant arbitrary-UID workload, and verifies default-deny traffic isolation. The lab was validated on ROSA HCP in `eu-west-2` on 2026-12-14 and requires an existing cluster; its stated additional AWS infrastructure cost is US$0 when worker capacity is available.

For EKS image-signature enforcement, AWS documents Gatekeeper with Ratify and its AWS Signer plugin, or Kyverno with the AWS Signer plugin. Both approaches require a Notation trust store and trust policy configured for the chosen admission controller. See [AWS's EKS verification guidance](https://docs.aws.amazon.com/eks/latest/userguide/image-verification.html) and the [platform flow guide](/architecture/container-platform-flow/). The local exercise demonstrates the generic Kubernetes admission boundary with a public Cosign test key; it does not configure AWS Signer, ECR credentials, or the AWS plugins.

The [roadmap](/roadmap/#security) lists every security competency and which ones have content.
