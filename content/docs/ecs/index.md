---
title: Amazon ECS learning path
description: Learn Amazon ECS from a first deployment to production operations. The path is being written; this page lists what exists today.
sidebar:
  order: 0
atlas:
  type: meta
  status: draft
  last_reviewed: 2026-11-19
  references:
    - title: Amazon ECS best practices
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/ecs-best-practices.html
---

The ECS path is being written. The [roadmap](/roadmap/#ecs) shows every planned ECS competency and which ones already have content.

## Available now

| Page | Type | Runs |
|---|---|---|
| [Task definitions, tasks, services and clusters](/ecs/concepts/) | Concept | Read-only |
| [Lab: your first deployment with ECS Express Mode](/ecs/express-first-deployment/) | Lab | Your AWS account, about US$0.10 |
| [Task memory and container memory on ECS](/ecs/task-memory/) | Lesson | Read-only; measured on Fargate |
| [It keeps restarting: three containers that exit immediately](/incidents/container-exits-immediately/) | Incident | Read-only, evidence from ECS and EKS |
| [Migration day: three services won't start](/incidents/image-pull-failures/) | Incident | Read-only, evidence from AWS |
| [Works on my laptop: exec format error](/incidents/exec-format-error/) | Incident | Read-only, evidence from AWS |
| [Two containers, one exit code: 137](/incidents/exit-code-137/) | Incident | Read-only, evidence from local and AWS |
| [Handle SIGTERM in every container](/practices/handle-sigterm/) | Best practice | |

For everything else, the [Amazon ECS best practices](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/ecs-best-practices.html) in the AWS documentation are the authoritative reference.
