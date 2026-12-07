---
title: Cloud computing concepts
description: Learn the shared responsibility model, cloud service models and the basic shape of AWS Regions and Availability Zones.
sidebar:
  order: 9
atlas:
  type: lesson
  status: draft
  last_reviewed: 2026-12-07
  level: beginner
  environment: conceptual
  competencies: [foundations.cloud.concepts]
  references:
    - title: AWS Cloud Computing
      url: https://aws.amazon.com/what-is-cloud-computing/
    - title: AWS Shared Responsibility Model
      url: https://aws.amazon.com/compliance/shared-responsibility-model/
    - title: AWS Global Infrastructure
      url: https://aws.amazon.com/about-aws/global-infrastructure/
  known_limitations:
    - AWS service availability, Region names and features change; consult current service documentation before selecting a Region.
---

## Learning objectives

- Explain cloud computing as on-demand access to configurable resources.
- Compare IaaS, PaaS and SaaS by operational responsibility.
- Explain the difference between an AWS Region and an Availability Zone.

## What changes in the cloud

Cloud computing provides resources through APIs and managed services instead of requiring an organization to own and operate every physical machine. The customer still chooses configurations, secures identities and data, monitors workloads, controls access and pays for consumed resources. Responsibility is shared and varies by service.

**IaaS** gives the customer more control over virtual machines, operating systems and networking, with more work to operate. **PaaS** manages more of the runtime or platform but still leaves application, identity, configuration and data responsibilities. **SaaS** delivers a finished application while customers still manage users, data handling and configuration. These are useful categories, not precise labels for every AWS service.

For example, with EC2 the customer manages the guest operating system and application. A managed container service removes some host work, but the customer still owns the task or pod configuration, IAM permissions, network design and application behavior. The provider's responsibility does not make insecure application settings safe.

## Regions and Availability Zones

An AWS Region is a separate geographic area containing multiple Availability Zones. An AZ is an isolated location within a Region, designed to provide fault separation. Not every service or feature is available everywhere, and service behavior can differ between Regions. Multi-AZ design requires deliberate placement and data/network decisions; simply choosing a Region does not make an application highly available.

## Cost and exercise

Cloud resources are not automatically free when idle. Compute hours, storage, public IPv4 addresses, logs and data transfer can have distinct charges. Before creating anything, estimate cost, identify recurring charges, set a budget alert where available, and understand cleanup.

Exercise: classify a self-managed EC2 application, an AWS-managed container control plane and an email SaaS service by which layers the customer still configures. For each, write one security task that remains yours.

Next: [navigate an AWS account and CLI safely](/foundations/aws-accounts-and-cli/).
