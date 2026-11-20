---
title: AWS Elastic Beanstalk
description: Running containers with Elastic Beanstalk, including the newer Beanstalk Cluster environments on Amazon EKS. What exists today, what we've measured, and what's coming.
sidebar:
  order: 0
  label: Overview
atlas:
  type: meta
  status: draft
  last_reviewed: 2026-11-20
  references:
    - title: What is AWS Elastic Beanstalk?
      url: https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/Welcome.html
    - title: Beanstalk Cluster
      url: https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/beanstalk-cluster.html
    - title: Beanstalk Cluster architecture
      url: https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/beanstalk-cluster-concepts.html
    - title: AWS Elastic Beanstalk pricing
      url: https://aws.amazon.com/elasticbeanstalk/pricing/
---

## Available now

| Page | Type | Runs |
|---|---|---|
| [Lab: your first Beanstalk Cluster environment](/elastic-beanstalk/cluster-first-environment/) | Lab (draft) | Your AWS account, about US$0.50 plus up to about US$1.00 while Beanstalk keeps its cluster |
| [Lab: your first Beanstalk Standard environment](/elastic-beanstalk/standard-first-environment/) | Lab | Your AWS account, about US$0.10 |
| [Moving from Elastic Beanstalk to ECS](/elastic-beanstalk/moving-to-ecs/) | Guide (draft) | Read-only |
| [The release that never went live](/incidents/beanstalk-release-never-live/) | Incident | Read-only; evidence from AWS (Cluster) |
| [The deploy that succeeded](/incidents/beanstalk-deploy-that-succeeded/) | Incident | Read-only; evidence from AWS (Standard) |

## Two kinds of environment

According to the [Beanstalk Cluster architecture](https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/beanstalk-cluster-concepts.html) page (checked 2026-11-20):

| | Beanstalk Standard | Beanstalk Cluster |
|---|---|---|
| **Runs on** | EC2 instances in an Auto Scaling group dedicated to the environment | Container images on an Amazon EKS cluster that Elastic Beanstalk creates and operates, and that several environments can share |
| **Capacity** | You set instance counts | Amazon EKS Auto Mode adds and removes nodes; you set application replica counts |
| **What you don't choose** | | The cluster, which cluster an environment runs on, or its Kubernetes version |

There is **no additional charge** for Elastic Beanstalk itself; you pay for the resources it creates ([pricing](https://aws.amazon.com/elasticbeanstalk/pricing/)). For Beanstalk Cluster, that includes the EKS cluster those environments run on.

## Already on the site

- [Choosing an AWS container service](/architecture/choosing-a-service/) compares Elastic Beanstalk with ECS, EKS and the others.
- [Lab: your first deployment with ECS Express Mode](/ecs/express-first-deployment/) shows a similar "give it a container" experience on plain ECS.
- [Lab: your first deployment on EKS Auto Mode](/eks/auto-mode-first-deployment/) shows the EKS Auto Mode layer that Beanstalk Cluster runs on.

## Facts we've checked

- A Cluster environment's EKS cluster stays for **about three hours** after its last environment is terminated, and its nodes kept running in our test. You pay for that time ([lab](/elastic-beanstalk/cluster-first-environment/), 2026-11-20).
- A release that never passes its health checks never takes traffic, and Beanstalk **rolls it back** after a timeout. We observed this; the Beanstalk Cluster docs we read don't describe it.
- Creating Cluster environments from the CLI needs **AWS CLI 2.36.47 or later**.

- With default settings, a Standard environment deploys **all at once**: a healthy release gave about 19 seconds of 502 errors, and a broken one was reported as a success while 92 of 98 requests failed ([Standard lab](/elastic-beanstalk/standard-first-environment/), 2026-11-20).

## Coming next

More Elastic Beanstalk competencies are listed on the [roadmap](/roadmap/#elastic-beanstalk).
