---
title: AWS Elastic Beanstalk
description: Running containers with Elastic Beanstalk, including the newer Beanstalk Cluster environments on Amazon EKS. This section is planned; here is what already exists and what is coming.
sidebar:
  order: 0
  label: Overview (planned)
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

:::note[Planned section]
There's no Elastic Beanstalk lesson or lab yet. The [roadmap](/roadmap/#elastic-beanstalk) lists the planned competencies, marked "No content yet" until they're written and tested.
:::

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

## Coming next

1. A lab: deploy the same container with Beanstalk Standard and with Beanstalk Cluster, and compare what each one creates and costs.
2. A guide to moving an Elastic Beanstalk environment to ECS.
