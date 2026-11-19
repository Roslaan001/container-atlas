---
title: Amazon EKS learning path
description: Learn Amazon EKS from a first deployment to production operations. The path is being written; this page lists what exists today.
sidebar:
  order: 0
atlas:
  type: meta
  status: draft
  last_reviewed: 2026-11-19
  references:
    - title: Amazon EKS Best Practices Guide
      url: https://docs.aws.amazon.com/eks/latest/best-practices/introduction.html
---

The EKS path is being written. The [roadmap](/roadmap/#eks) shows every planned EKS competency and which ones already have content.

## Available now

| Page | Type | Runs |
|---|---|---|
| [Lab: your first deployment on EKS Auto Mode](/eks/auto-mode-first-deployment/) | Lab | Your AWS account, about US$0.30 |
| [It keeps restarting: three containers that exit immediately](/incidents/container-exits-immediately/) | Incident | Read-only, evidence from ECS and EKS |
| [Two containers, one exit code: 137](/incidents/exit-code-137/) | Incident | Read-only, evidence from local, ECS and EKS |
| [Works on my laptop: exec format error](/incidents/exec-format-error/) | Incident | Read-only, evidence from Fargate, Lambda and EKS |
| [Migration day: three services won't start](/incidents/image-pull-failures/) | Incident | Read-only, evidence from ECS and EKS |
| [Handle SIGTERM in every container](/practices/handle-sigterm/) | Best practice | Includes a measured rollout on EKS |

For everything else, the [Amazon EKS Best Practices Guide](https://docs.aws.amazon.com/eks/latest/best-practices/introduction.html) in the AWS documentation is the authoritative reference.
