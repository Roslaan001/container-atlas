---
title: A beginner's route through AWS containers
description: Move from the existing local container path to a first AWS lab, then choose a container service to explore.
sidebar:
  order: 1
  label: Beginner learning path
atlas:
  type: meta
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: beginner
  environment: conceptual
  references:
    - title: Choosing an AWS container service
      url: https://docs.aws.amazon.com/decision-guides/latest/decision-guides/choosing-aws-container-service.html
    - title: What is Amazon ECS?
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/Welcome.html
    - title: What is Amazon EKS?
      url: https://docs.aws.amazon.com/eks/latest/userguide/what-is-eks.html
    - title: Using container images with Lambda
      url: https://docs.aws.amazon.com/lambda/latest/dg/images-create.html
    - title: What is AWS Batch?
      url: https://docs.aws.amazon.com/batch/latest/userguide/what-is-batch.html
    - title: What is AWS Elastic Beanstalk?
      url: https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/Welcome.html
    - title: AWS Fargate on Amazon EKS
      url: https://docs.aws.amazon.com/eks/latest/userguide/fargate.html
    - title: Fargate compute environments for AWS Batch
      url: https://docs.aws.amazon.com/batch/latest/userguide/fargate.html
    - title: What is Red Hat OpenShift Service on AWS?
      url: https://docs.aws.amazon.com/rosa/latest/userguide/what-is-rosa.html
  known_limitations:
    - This page sequences existing Container Atlas content; completing it does not establish production experience across every AWS container service.
---

This route helps you get oriented without trying to learn every AWS container service at once. It links the existing local path, gives you a first low-cost step in AWS, and then points you to a service path that matches the kind of workload you want to run.

## 1. Learn the local container basics

If you do not have an AWS account or do not want to use one yet, start with the [local, no-AWS path](/paths/#no-aws-path). It already sequences the container and image basics, graceful shutdown and an incident investigation. When you are ready to use AWS, read [Before your first AWS container lab](/foundations/first-aws-container-lab/) for account, CLI, permissions, cost and cleanup guidance.

**Checkpoint:** Explain what an image is, how it differs from a running container, and what information you would inspect when a container exits.

## 2. Understand the service choices

Read [Choosing an AWS container service](/architecture/choosing-a-service/) and use its questions to compare a web service, a short-running function and a queued job. Then skim the relevant overviews:

- **ECS** provides AWS-native container orchestration. **EKS** provides managed Kubernetes.
- **Lambda** can deploy function code packaged as a container image. **AWS Batch** queues jobs and schedules them onto available compute.
- **Elastic Beanstalk** provisions infrastructure for web applications. Standard environments run on EC2, and Cluster environments run on EKS.
- **Fargate** provides managed compute for ECS tasks, supported EKS pods and AWS Batch jobs in Fargate compute environments (ECS-orchestrated).
- **ECR** stores container images. **ROSA** provides managed Red Hat OpenShift on AWS.

The [ECS](/ecs/), [EKS](/eks/), [Lambda](/lambda/), [Batch](/batch/), [Elastic Beanstalk](/elastic-beanstalk/), [Fargate](/fargate/), [ECR](/ecr/) and [ROSA](/rosa/) overviews link into the service material. Use the chooser's questions to compare the services against your workload's requirements.

**Checkpoint:** For each of the three sample workloads, name a plausible service and one reason you would investigate it further.

## 3. Put an image in ECR

When you are ready to use AWS, complete the [immutable ECR image lab](/ecr/immutable-image-lab/). It teaches the shared image registry step without first creating a cluster or running a long-lived service. Review the lab's permissions, cost estimate and cleanup instructions before starting.

**Checkpoint:** Push an image, identify it by digest, and confirm the lab resources are removed using its verification command.

## 4. Choose one first deployment

Pick a route that fits your goal, prerequisites and budget. The ROSA lab requires an existing cluster with spare worker capacity. Its cleanup removes the lab project, so the cluster's existing charges continue.

| Goal | First deployment |
|---|---|
| Run a web service with AWS-native orchestration | [ECS Express Mode](/ecs/express-first-deployment/) |
| Learn Kubernetes concepts on AWS | [EKS Auto Mode](/eks/auto-mode-first-deployment/), then [Pods, Deployments and Services](/eks/workloads/) |
| Run an event- or request-driven function | [Lambda container function](/lambda/container-first-function/) |
| Run a queued job | [AWS Batch first job](/batch/first-job/) |
| Deploy an existing application through a managed platform | [Elastic Beanstalk Standard environment](/elastic-beanstalk/standard-first-environment/) |
| Learn OpenShift on AWS | [ROSA first application](/rosa/first-application-lab/) |

**Checkpoint:** Confirm the expected response or job result, identify the main resources the lab created, and run its cleanup verification.

## 5. Continue with the matching path

Use the [role-based learning paths](/paths/#role-paths) to follow competencies for developer, DevOps, SRE, platform, architect, security or FinOps work. In your chosen service area, continue with its networking, security, observability, cost and troubleshooting material. Try an incident before opening its hints.

Explain what triggers the workload or sends it traffic, which identity pulls the image, which identity the application uses if it calls AWS APIs, and where you would look for health signals and logs. Mark a roadmap competency as demonstrated only when you can perform its outcome yourself.
