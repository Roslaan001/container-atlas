---
title: Review platform roles and require IMDSv2 on container hosts
description: Separate platform, host, and application identities, review their permissions, and verify EC2 container hosts require IMDSv2.
sidebar:
  order: 3
  label: Platform roles and IMDSv2
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: intermediate
  environment: conceptual
  services: [ECS, EKS, Elastic Beanstalk]
  competencies:
    - security.iam.platform-roles
    - security.hosts.imdsv2
  references:
    - title: Elastic Beanstalk service roles and instance profiles
      url: https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/concepts-roles.html
    - title: Amazon ECS IAM roles for tasks
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/security-iam-roles.html
    - title: Amazon EKS cluster IAM role
      url: https://docs.aws.amazon.com/eks/latest/userguide/cluster-iam-role.html
    - title: Amazon EKS node IAM role
      url: https://docs.aws.amazon.com/eks/latest/userguide/create-node-role.html
    - title: Configure the instance metadata service
      url: https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/configuring-instance-metadata-options.html
  practice_rubric:
    mode: practical
    objective: Trace the roles used by an EC2-backed container platform and verify IMDSv2 on the running host without accessing credentials.
    task: |
      On an existing dedicated non-production Elastic Beanstalk, ECS on EC2, or EKS environment, inventory the service/platform role, host or node role, workload role, and—on ECS—the task execution role. Read the trust relationships and permission-policy attachments, and inspect the EC2 instance metadata options for HttpTokens. Use read-only AWS APIs and do not request a metadata credential document or modify an IAM policy.
    acceptance_criteria:
      - Identify the principal that assumes each role and map its role to a platform action.
      - Show the actual instance-level HttpTokens setting is required; do not rely only on a launch-template or environment default.
      - Explain any broad or unrelated permission as a review finding without changing it during this assessment.
      - Distinguish host/instance credentials from workload credentials and never retrieve, copy, or submit credential values.
      - Redact account IDs, private resource names, role ARNs, and policy details before sharing evidence publicly.
    evidence: command-output
    evaluation: self-assessed
---

Container platforms use several identities because different components perform different jobs. Review each identity by asking: **who assumes it, what action does it perform, and which resource does it need to reach?** Avoid treating a platform role as an application role or granting a broad policy to every role for convenience.

## Separate the identity layers

| Identity | Typical purpose | Review focus |
|---|---|---|
| Platform or service role | Lets a managed service create or manage infrastructure on your behalf | Trust policy names the intended service; permissions match the service's documented operations |
| Host or node role | Lets EC2 worker nodes register and retrieve images or required infrastructure data | Limit to node functions; do not place application-only permissions here |
| Task or Pod role | Lets application code call AWS APIs | Grant only the APIs and resources that application needs |
| Task execution role | Lets ECS retrieve images, write logs, and fetch configured secrets before the application runs | Keep it distinct from the application's runtime role |

Elastic Beanstalk Standard and Cluster environments create different combinations of service, instance, cluster, and node roles. ECS and EKS separate control-plane, node, and workload identities; ECS also has a distinct task execution role. Use the service's role documentation to build an inventory before editing policies.

## Review roles safely

For every role, inspect its trust relationship, attached managed policies, inline policies, permission boundaries, and resource policies that grant it access. Trace the actual principal used for each operation; for example, distinguish the role that pulls an image from the role the application uses after startup. Remove a permission only after confirming which component depends on it.

## Require IMDSv2 on EC2 container hosts

The EC2 instance metadata service can provide temporary credentials to software on a host. Requiring IMDSv2 means requests must use its session-token flow; it does not replace least-privilege IAM or host and network isolation. Configure the instance metadata options so `HttpTokens` is `required`, then verify the setting on the launched instances, including instances created by the managed platform.

During verification, check the actual instance metadata options rather than only the launch template or environment configuration. A managed service may create instances through a different resource path than expected. The [Elastic Beanstalk Standard lab](/elastic-beanstalk/standard-first-environment/) demonstrates instance-level verification; the [security overview](/security/) links the related workload identity lessons.
