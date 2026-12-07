---
title: Understand AWS IAM
description: Learn identities, roles, policies, temporary credentials and least privilege before deploying workloads.
sidebar:
  order: 11
atlas:
  type: lesson
  status: draft
  last_reviewed: 2026-12-07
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
  known_limitations:
    - Effective authorization can involve identity policies, resource policies, permission boundaries, session policies and organization controls; evaluate the complete request context.
---

## Learning objectives

- Distinguish an identity, a role and a policy.
- Explain explicit deny and why one allow statement may not grant access.
- Choose temporary role credentials over embedded long-lived keys.

## Identity and permission

IAM controls authentication (who or what made the request) and authorization (whether that request is permitted). A policy is a document describing allowed or denied actions and resources, often with conditions. A user is an identity that can have long-lived credentials; a role is assumed to obtain temporary session credentials. Workloads should normally receive a role through the service rather than store a human's keys.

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

This illustrative identity policy allows a specific read action on a path. It does not prove that a request succeeds: an explicit deny, missing trust relationship, bucket policy, encryption-key policy, organization control or other condition can still prevent access. The example ARN is not a real resource.

## Least privilege

Start from the required API actions and resource scope; avoid `Action: "*"` and `Resource: "*"` unless the operation genuinely requires them and the risk is understood. Use separate roles for different workloads and purposes. Review trust policies as well as permission policies: the trust policy determines who can assume the role.

Credentials are sensitive even when temporary. Do not print them, commit them, place them in container images or pass them through broadly visible logs. Use IAM Identity Center or an approved federation route for humans, and workload identity mechanisms for services.

## Mistakes and exercise

- Authentication succeeded does not mean authorization succeeded.
- A task execution role and an application task role serve different ECS responsibilities; do not combine them without a reason.
- `iam:PassRole` is a sensitive permission because it allows a principal to assign a role to a service.
- Policy simulators and access analyzer tools help, but cannot replace evaluating real resource policies and organization controls.

Exercise: in the JSON example, identify the action and resource scope. Change the bucket path on paper to one exact object and explain why a broad wildcard is risky. Do not attach or edit policies in a real account.

Next: [trace traffic through an AWS VPC](/foundations/aws-vpc-basics/).
