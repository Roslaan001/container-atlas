---
title: How best practices work here
description: Why Container Atlas does not copy the AWS best practices guides, and what it adds on top of them.
sidebar:
  order: 0
atlas:
  type: meta
  status: reviewed
  last_reviewed: 2026-11-19
  references:
    - title: Amazon EKS Best Practices Guide
      url: https://docs.aws.amazon.com/eks/latest/best-practices/introduction.html
    - title: Amazon ECS best practices
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/ecs-best-practices.html
---

AWS already publishes a detailed [Amazon EKS Best Practices Guide](https://docs.aws.amazon.com/eks/latest/best-practices/introduction.html) and [Amazon ECS best practices](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/ecs-best-practices.html). They are maintained by the service teams, and they change when the services change. **Container Atlas does not copy or reword them.** A copy would become outdated without anyone noticing.

Instead, each practice page here adds what a checklist cannot give you:

| Section | Question it answers |
|---|---|
| **Why** | What actually goes wrong without this practice? |
| **Evidence** | A reproduced failure, usually linked to an incident in the [Incident Library](/incidents/exit-code-137/). |
| **Trade-offs** | When it is reasonable *not* to follow it, and what it costs. |
| **How to check** | A command, a query, or a tool such as AWS Security Hub, EKS cluster insights, Trusted Advisor or kube-bench that tells you whether you comply. |
| **ECS / EKS specifics** | How the same principle maps onto each service's settings. |
| **Official guidance** | A deep link to the relevant section of the AWS guide. |

Practices that apply to both services, such as graceful shutdown, resource sizing or least-privilege task roles, are written once and cover both. Practices specific to one service, such as Pod IP planning with the VPC CNI, live under that service.

:::note[Checking a real account]
Container Atlas does not connect to your AWS account. To check an existing environment against best practices, use the tools AWS and the community already provide, which run with your own credentials. Each practice page lists the relevant check. The reasoning is recorded in `docs/adr/0002-no-hosted-account-connection.md` in the repository.
:::
