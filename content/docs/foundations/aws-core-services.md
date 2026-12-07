---
title: Choose AWS compute, storage and observability services
description: Build a beginner mental model of EC2, S3, EBS, EFS, load balancing, CloudWatch and CloudTrail.
sidebar:
  order: 13
atlas:
  type: lesson
  status: draft
  last_reviewed: 2026-12-07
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
  known_limitations:
    - Service features and prices vary by Region and change; use current service documentation and AWS pricing tools for decisions.
---

## Learning objectives

- Choose between virtual machine compute, object storage and block storage for simple needs.
- Explain the different roles of EBS, EFS and S3.
- Distinguish operational telemetry from API audit history.

## Compute and storage

**Amazon EC2** provides virtual machine instances. You choose an instance type and configure the guest operating system, network and workload; managed container services build on compute but change which parts you operate.

**Amazon EBS** provides block storage volumes for EC2 use cases such as a boot or data disk. **Amazon EFS** provides a managed shared file system accessed over a network by supported clients. **Amazon S3** is object storage addressed by buckets and keys; it is not a mounted block disk. Choose based on access pattern, durability, latency, sharing, lifecycle and cost—not only on a familiar name.

An Application Load Balancer works at the application layer for supported protocols such as HTTP/HTTPS; a Network Load Balancer handles connection-level traffic and other use cases. Both need listeners, targets and health behavior configured correctly. They do not repair an unhealthy application.

## Observe and audit

CloudWatch holds metrics, logs and alarms used to understand runtime behavior. CloudTrail records AWS API activity and can help answer who called which AWS API and when. They answer different questions; enable and retain data according to security, privacy and cost requirements.

Systems Manager offers fleet-management capabilities for supported resources. Secrets Manager and Systems Manager Parameter Store can store application configuration/secrets with different feature and pricing details; select based on rotation, access and lifecycle needs. KMS manages cryptographic keys and policy, but encryption does not replace access control. AWS Budgets can notify on cost thresholds; notifications are not hard spending caps.

## Cost and exercise

Charges may include instance time, storage capacity, requests, load balancer hours, log ingestion/retention, NAT processing and data transfer. The AWS Pricing Calculator is an estimate based on your inputs, not a bill guarantee. Prices, free-tier eligibility and taxes depend on current terms and usage.

Exercise: choose a service for each requirement: store uploaded photos, boot an EC2 instance, retain a shared directory, inspect application logs, investigate a user changing a security group. Explain your selection and one cost or security concern. Do not provision resources.

## Common mistakes

- Treating S3 as a POSIX filesystem or EBS as an object store.
- Assuming CloudTrail provides application logs or CloudWatch records every API caller.
- Assuming a budget alert prevents charges.
- Selecting a single-AZ resource without considering failure and recovery needs.

Next: [use Git and GitHub](/foundations/git-and-github/).
