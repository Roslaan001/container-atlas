---
title: Cloud computing concepts
description: Learn the shared responsibility model, cloud service models and the basic shape of AWS Regions and Availability Zones.
sidebar:
  order: 9
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-24
  level: beginner
  environment: conceptual
  competencies: [foundations.cloud.concepts]
  references:
    - title: AWS Cloud Computing
      url: https://aws.amazon.com/what-is-cloud-computing/
    - title: AWS Shared Responsibility Model
      url: https://aws.amazon.com/compliance/shared-responsibility-model/
    - title: AWS Regions and Availability Zones
      url: https://docs.aws.amazon.com/global-infrastructure/latest/regions/aws-regions-availability-zones.html
    - title: AWS shared responsibility model for Amazon ECS
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/security-shared-model.html
    - title: Managing your costs with AWS Budgets
      url: https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-managing-costs.html
  known_limitations:
    - Service responsibilities, availability and prices vary by service and Region; use current service documentation and pricing before making a deployment decision.
---

## Learning objectives

- Explain cloud computing as on-demand access to configurable resources.
- Compare IaaS, PaaS and SaaS by operational responsibility.
- Explain the difference between an AWS Region and an Availability Zone.
- Name workload needs that should influence Region selection.

## On-demand resources and responsibility

Cloud computing provides network-accessible technology resources when you need them. Instead of buying and operating every physical server, an organization can provision compute, storage, databases and other services through a provider. Usage can be increased or reduced as needs change, and charges depend on the services and options in use. Provisioning quickly does not remove the need to plan access, resilience, operations and cost.

The provider operates the cloud infrastructure, while the customer remains responsible for parts of the workload and its configuration. AWS describes this as security **of** the cloud and security **in** the cloud. The exact division changes with the service and how it is configured.

| Example | Provider operates | Customer still configures or operates |
|---|---|---|
| Amazon EC2 | Physical facilities, hardware and virtualization | Guest operating system and patches, installed software, security groups, workload and data |
| Amazon ECS on EC2 | ECS control plane, AWS facilities, hardware and virtualization | EC2 container instances, host operating system, capacity, task and application configuration, IAM and network choices |
| Amazon ECS on Fargate | ECS control plane, AWS facilities and the underlying task compute | Container image and application, task definition, IAM roles, network settings and data |
| SaaS email | Application and underlying platform | Users, access, configuration and how the organization handles its data |

- **Infrastructure as a service (IaaS)** gives you infrastructure such as virtual machines and networking. On EC2, you manage the guest operating system and the application.
- **Platform as a service (PaaS)** gives you a managed platform for deploying applications. The provider operates more of the stack while you manage your application, data and settings.
- **Software as a service (SaaS)** gives you a finished application, such as hosted email. You manage how your organization configures and uses it.

A service can combine managed and customer-managed parts. Check its responsibility guidance before deciding who patches, configures or monitors a component.

## Regions and Availability Zones

An AWS Region is a separate geographic area. Each Region contains multiple Availability Zones (AZs); an AZ consists of one or more discrete data centers with separate facilities and redundant power, networking and connectivity. AZs are designed to provide fault separation while supporting low-latency connections between them.

Choose a Region using the needs of the workload: where users and data are, which services and features are available, legal or organizational requirements, and current cost. A resource in one AZ can still be affected by a failure in that AZ. A multi-AZ design needs the application, data and traffic routing to use more than one AZ appropriately; selecting a Region alone does not make an application highly available.

## Cost and exercise

Cloud resources can continue to incur charges while idle. Compute time, storage, public IPv4 addresses, logs and data transfer can have separate charges. Before creating anything, estimate the cost, identify recurring charges, and plan how to find and remove the resources afterward. A budget alert helps notify you about spend; it is not a spending cap.

Exercise: compare a container application on ECS with EC2 capacity to one on Fargate, then compare both with a SaaS email service. For each, list one thing AWS operates, one thing the customer configures, and one cost or availability question to answer before deployment. Do not provision resources.

Next: [navigate an AWS account and CLI safely](/foundations/aws-accounts-and-cli/).
