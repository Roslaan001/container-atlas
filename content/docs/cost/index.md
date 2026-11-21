---
title: Cost engineering
description: What container workloads on AWS cost, what keeps charging when nothing runs, and how to prove you've cleaned up. Every number comes from something we ran or priced.
sidebar:
  order: 0
  label: Overview
atlas:
  type: meta
  status: draft
  last_reviewed: 2026-11-20
---

Cost engineering here means three habits: **know the cost shape** of what you run, **find what keeps charging**, and **prove cleanup worked**. Every price on this site comes from the AWS Price List API or a pricing page on a stated date, and most numbers come from our own runs.

## Pages

| Page | What you'll learn |
|---|---|
| [Costs that keep running](/cost/idle-costs/) | Control plane fees, load balancers, NAT gateways, public IPv4 addresses, log storage, and deletions that happen hours later, with commands to find each one |
| [Get warned before the bill does](/cost/budgets/) | AWS Budgets alerts on actual and forecasted spend, and the inactive-tag trap that makes a budget track nothing |

## Elsewhere on the site

| Competency | Where it's taught |
|---|---|
| Compare the cost shape of container services | [Choosing an AWS container service](/architecture/choosing-a-service/), [ROSA compared with EKS](/rosa/openshift-vs-eks/), [Moving from Elastic Beanstalk to ECS](/elastic-beanstalk/moving-to-ecs/) |
| Spot defaults that overprovision | [Task memory and container memory on ECS](/ecs/task-memory/), [ECS Express Mode lab](/ecs/express-first-deployment/) (its default task is four times the size the lab needs) |
| Plan around service quotas | [Beanstalk Standard lab](/elastic-beanstalk/standard-first-environment/): an Immutable deploy that hung on an 8-vCPU quota |
| Stop paying for images nobody runs | [Expire old images with ECR lifecycle policies](/ecr/lifecycle-policies/) |
| Prove that cleanup worked | Every AWS lab ends with `verify-cleanup.sh`; the [lab safety standard](/about/lab-safety/) explains why |

To estimate a whole application's monthly bill before you build it, such as a three-tier web app with a database, use the [cost estimator](/pricing/). It prices the same application on every container platform and in every commercial AWS Region, and shows the formula behind every line.

The [Labs page](/labs/) lists every lab with its cost to finish and its cost per hour if left running.

The [roadmap](/roadmap/#finops) lists every cost competency and which ones have content.
