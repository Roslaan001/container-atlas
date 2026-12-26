---
title: Understand AWS IAM
description: Learn identities, roles, policies, temporary credentials and least privilege before deploying workloads.
sidebar:
  order: 11
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: beginner
  environment: conceptual
  competencies: [foundations.aws.iam]
  references:
    - title: IAM user guide
      url: https://docs.aws.amazon.com/IAM/latest/UserGuide/introduction.html
    - title: IAM roles
      url: https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles.html
    - title: IAM policy evaluation logic
      url: https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic.html
    - title: IAM best practices
      url: https://docs.aws.amazon.com/IAM/latest/UserGuide/best-practices.html
    - title: Passing an IAM role to an AWS service
      url: https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_use_passrole.html
    - title: Amazon ECS task IAM role
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task-iam-roles.html
    - title: Permissions for Amazon S3 API operations
      url: https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-with-s3-policy-actions.html
  known_limitations:
    - Effective authorization can involve identity policies, resource policies, permission boundaries, session policies and organization controls; evaluate the complete request context.
---

## Learning objectives

- Distinguish an identity, a role and a policy.
- Explain explicit deny and why one allow statement may not grant access.
- Choose temporary role credentials over embedded long-lived keys.

## Identity and permission

Authentication establishes which principal made the request. Authorization determines whether that principal can perform the requested action on the resource. An IAM policy describes allowed or denied actions and can limit them to particular resources or conditions. An IAM user can have long-lived credentials. A principal that assumes a role uses temporary session credentials. Give workloads a role through the service so they can obtain their own temporary credentials.

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Action": "s3:GetObject",
    "Resource": "arn:aws:s3:::example-training-bucket/reports/*"
  }]
}
```

This example grants the `s3:GetObject` action on keys beginning with `reports/` in the example bucket. The statement covers object reads. Listing the bucket requires a separate action, `s3:ListBucket`, on the bucket ARN. AWS evaluates the whole request, so an applicable explicit deny overrides the allow. Other controls, such as a permissions boundary or the policy on a KMS key, can also affect whether the read succeeds.

## Least privilege

Start from the required API actions and the narrowest resource scope each action supports. Some actions require `Resource: "*"` because they do not support resource-level permissions. Use separate roles for different workloads and purposes. A role's trust policy governs who can assume it. Its permissions policies govern which actions a session can perform, subject to the other controls AWS evaluates.

Credentials are sensitive even when temporary. Do not print them, commit them, place them in container images or pass them through broadly visible logs. Use IAM Identity Center or an approved federation route for humans, and workload identity mechanisms for services.

## Mistakes and exercise

- After confirming the caller identity, check whether it has permission for the specific action and resource.
- In ECS, the task execution role lets the agent perform setup such as pulling an image from private ECR. The task role supplies credentials to the application in the container.
- `iam:PassRole` is a sensitive permission because it allows a principal to assign a role to a service.
- Policy simulators and access analyzer tools help, but cannot replace evaluating real resource policies and organization controls.

Exercise: in the JSON example, identify the action and resource scope. Change the bucket path on paper to one exact object and explain why a broad wildcard is risky. Do not attach or edit policies in a real account.

Next: [trace traffic through an AWS VPC](/foundations/aws-vpc-basics/).
