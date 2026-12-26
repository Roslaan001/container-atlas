---
title: Choose AWS compute, storage and observability services
description: Build a beginner mental model of EC2, S3, EBS, EFS, load balancing, CloudWatch and CloudTrail.
sidebar:
  order: 13
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: beginner
  environment: conceptual
  competencies: [foundations.aws.building-blocks]
  references:
    - title: Amazon EC2 User Guide
      url: https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/concepts.html
    - title: Amazon S3 User Guide
      url: https://docs.aws.amazon.com/AmazonS3/latest/userguide/Welcome.html
    - title: Amazon EBS User Guide
      url: https://docs.aws.amazon.com/ebs/latest/userguide/what-is-ebs.html
    - title: Amazon EFS User Guide
      url: https://docs.aws.amazon.com/efs/latest/ug/whatisefs.html
    - title: Amazon CloudWatch User Guide
      url: https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/WhatIsCloudWatch.html
    - title: AWS CloudTrail User Guide
      url: https://docs.aws.amazon.com/awscloudtrail/latest/userguide/cloudtrail-user-guide.html
    - title: AWS Pricing Calculator
      url: https://calculator.aws/
    - title: Elastic Load Balancing User Guide
      url: https://docs.aws.amazon.com/elasticloadbalancing/latest/userguide/what-is-load-balancing.html
    - title: AWS Budgets
      url: https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-managing-costs.html
    - title: AWS Systems Manager Parameter Store
      url: https://docs.aws.amazon.com/systems-manager/latest/userguide/systems-manager-parameter-store.html
    - title: AWS Secrets Manager User Guide
      url: https://docs.aws.amazon.com/secretsmanager/latest/userguide/intro.html
  known_limitations:
    - Service features and prices vary by Region and change; use current service documentation and AWS pricing tools for decisions.
---

## Learning objectives

- Choose between virtual machine compute, object storage and block storage for simple needs.
- Explain the different roles of EBS, EFS and S3.
- Distinguish operational telemetry from API audit history.

## Compute and storage

**Amazon EC2** provides virtual machine instances. You choose an instance type and configure the guest operating system, network and workload; managed container services build on compute but change which parts you operate.

**Amazon EBS** provides block storage volumes for EC2, such as a boot or data disk. An EBS volume attaches to an instance in the same Availability Zone. **Amazon EFS** provides a managed shared file system that supported clients mount over NFS. **Amazon S3** stores objects addressed by bucket and key. Start with how the application accesses the data, then compare sharing, latency, recovery and cost requirements.

An Application Load Balancer can route HTTP requests using fields such as the host or path. A Network Load Balancer routes traffic using transport protocols such as TCP or UDP. Both require listeners, target groups and health checks suitable for the application.

## Observe and audit

CloudWatch collects operational data such as application logs and metrics and can trigger alarms. CloudTrail records AWS activity for auditing and can help identify the caller and time of a security group change. Which activity is recorded and how long you can query it depend on the CloudTrail event category and configuration.

Systems Manager includes fleet-management capabilities and Parameter Store, which can hold configuration and encrypted values. Secrets Manager also supports managing and rotating credentials. Select a store based on lifecycle and access requirements. For costs, AWS Budgets can send threshold notifications, which warn you about spending and can arrive after usage occurs.

## Cost and exercise

Charges may include instance time, storage capacity, requests, load balancer hours, log ingestion/retention, NAT processing and data transfer. The AWS Pricing Calculator is an estimate based on your inputs, not a bill guarantee. Prices, free-tier eligibility and taxes depend on current terms and usage.

Exercise: choose a service for each requirement: store uploaded photos, boot an EC2 instance, retain a shared directory, inspect application logs, investigate a user changing a security group. Explain your selection and one cost or security concern. Do not provision resources.

## Common mistakes

- Treating S3 as a POSIX filesystem or EBS as an object store.
- Assuming CloudTrail provides application logs or CloudWatch records every API caller.
- Assuming a budget alert prevents charges.
- Selecting a single-AZ resource without considering failure and recovery needs.

Next: [use Git and GitHub](/foundations/git-and-github/).
