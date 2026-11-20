---
title: Security
description: Securing container workloads on AWS, from the image to the IAM roles a platform asks for. Where each topic is taught on the site, and what's coming.
sidebar:
  order: 0
  label: Overview
atlas:
  type: meta
  status: draft
  last_reviewed: 2026-11-20
---

Container security on AWS is mostly about four things: **what's in the image**, **which image actually runs**, **what the running container is allowed to do**, and **what the platform around it is allowed to do**. These pages are spread across the site, next to the service they apply to; this overview collects them.

## Where each topic is taught

| Competency | Where it's taught |
|---|---|
| Scan images, and know what the scan misses | [Scan language packages, not just the OS](/practices/ecr-scan-language-packages/), [Lambda container image lab](/lambda/container-first-function/) |
| Make what you deploy unchangeable | [Make image tags immutable, and deploy by digest](/practices/ecr-immutable-tags/), [Lambda container image lab](/lambda/container-first-function/) |
| Separate what a workload can do from what starts it | [Migration day: three services won't start](/incidents/image-pull-failures/) (an execution role with no ECR access), [Moving from Elastic Beanstalk to ECS](/elastic-beanstalk/moving-to-ecs/) |
| Review the roles a managed platform asks for | The [Beanstalk Cluster](/elastic-beanstalk/cluster-first-environment/) and [Beanstalk Standard](/elastic-beanstalk/standard-first-environment/) labs create exactly the roles AWS documents |
| Require IMDSv2 on container hosts | [Beanstalk Standard lab](/elastic-beanstalk/standard-first-environment/) (`DisableIMDSv1`, verified on the instances) |

## Coming next

- Giving containers secrets from Secrets Manager or Parameter Store without baking them in.
- Running containers as a non-root user, and how OpenShift enforces it.

The [roadmap](/roadmap/#security) lists every security competency and which ones have content.
