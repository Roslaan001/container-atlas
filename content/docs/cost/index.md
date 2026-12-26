---
title: Cost engineering
description: Estimate AWS container workload costs, find resources that keep charging, and verify cleanup.
sidebar:
  order: 0
  label: Overview
atlas:
  type: meta
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
---

Estimate the workload cost before deployment, identify what can keep charging afterward, and verify cleanup. When a page reports an estimate or a measured cost, read its Region, date and workload assumptions before using the number.

## Pages

| Page | What you'll learn |
|---|---|
| [Costs that keep running](/cost/idle-costs/) | Control plane fees, load balancers, NAT gateways, public IPv4 addresses, log storage, and deletions that happen hours later, with commands to find each one |
| [Get warned before the bill does](/cost/budgets/) | AWS Budgets alerts on actual and forecasted spend, and the inactive-tag trap that makes a budget track nothing |
| [Check quotas before deployment and prove cleanup afterward](/cost/environment-lifecycle-guardrails/) | Check rollout peak capacity against account quotas, then verify cleanup and delayed resource deletion |

## Elsewhere on the site

| Competency | Where it's taught |
|---|---|
| Compare the cost shape of container services | [Choosing an AWS container service](/architecture/choosing-a-service/), [ROSA compared with EKS](/rosa/openshift-vs-eks/), [Moving from Elastic Beanstalk to ECS](/elastic-beanstalk/moving-to-ecs/) |
| Spot defaults that overprovision | [Task memory and container memory on ECS](/ecs/task-memory/), [ECS Express Mode lab](/ecs/express-first-deployment/) (compare the lab's workload with the default task sizing) |
| Plan around service quotas | [Quota and cleanup guardrails](/cost/environment-lifecycle-guardrails/), then the [Beanstalk Standard lab](/elastic-beanstalk/standard-first-environment/) for a quota-related failure |
| Stop paying for images nobody runs | [Expire old images with ECR lifecycle policies](/ecr/lifecycle-policies/) |
| Prove that cleanup worked | [Quota and cleanup guardrails](/cost/environment-lifecycle-guardrails/), the lab cleanup checks, and the [lab safety standard](/about/lab-safety/) |

To estimate a whole application's monthly bill before you build it, such as a three-tier web app with a database, use the [cost estimator](/pricing/). Compare the supported services and Regions using the same workload inputs. Check the assumptions and formulas behind the estimate.

The [Labs page](/labs/) lists every lab with its cost to finish and its cost per hour if left running.

The [roadmap](/roadmap/#finops) lists every cost competency and which ones have content.
