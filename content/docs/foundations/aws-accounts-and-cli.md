---
title: Navigate an AWS account and CLI safely
description: Understand accounts, Regions, the Management Console and AWS CLI identity before changing cloud resources.
sidebar:
  order: 10
atlas:
  type: lesson
  status: draft
  last_reviewed: 2026-12-07
  level: beginner
  environment: conceptual
  competencies: [foundations.aws.account-cli]
  references:
    - title: AWS account management
      url: https://docs.aws.amazon.com/accounts/latest/reference/accounts-welcome.html
    - title: AWS Management Console
      url: https://docs.aws.amazon.com/awsconsolehelpdocs/latest/gsg/what-is.html
    - title: AWS CLI configuration
      url: https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-files.html
    - title: GetCallerIdentity API
      url: https://docs.aws.amazon.com/STS/latest/APIReference/API_GetCallerIdentity.html
  known_limitations:
    - CLI output and authentication setup depend on AWS CLI version and organization policy; no cloud operation is run by this lesson.
---

## Learning objectives

- Distinguish an AWS account, a Region and an identity.
- Locate a service in the Management Console without confusing browser session with CLI credentials.
- Verify the active AWS CLI identity and profile before any operation.

## Account and Region

An AWS account is a security and billing boundary. Organizations can group accounts and apply policies, but do not assume two accounts share identities or resources. A Region is a geographic service area; resources are often regional, while some account-level settings and services have different scopes.

The Management Console is a browser interface authenticated through its own session. To orient yourself, check the account menu in the upper-right, use the service search to open a service, and confirm the selected Region in the Region selector before reviewing resources. Console layouts change; verify the current account and Region on each service page. The CLI is a separate command-line client whose credentials may come from a role, IAM Identity Center, environment, shared config or another provider. Signing into the console does not guarantee the CLI is configured for the same account.

## Verify before you act

```sh
aws --version
aws configure list
aws sts get-caller-identity
aws sts get-caller-identity --profile training
```

The first prints the installed CLI version. `configure list` shows where settings were sourced; redact account and credential metadata before sharing. `get-caller-identity` returns the account ID and principal ARN associated with the request. The named-profile command works only if that profile is configured and authorized.

Before a create, update or delete command, check the profile, account, Region, resource name, estimated charge and cleanup plan. Prefer read-only `describe` or `list` commands while learning. Never paste access keys into a lesson, terminal transcript or repository.

## Cost, mistakes and exercise

Regions can have different prices and service availability. The CLI's default Region is not necessarily the one you expect; use `aws configure get region --profile training` and pass `--region` explicitly when appropriate. A successful identity check verifies who signed the request, not whether a requested action is safe.

Exercise: using a sandbox profile only if one has already been provisioned, run the identity checks and record the selected account suffix and ARN role name privately. If you do not have a profile, inspect `aws --version` and read the CLI configuration docs; do not create credentials or resources just to complete the exercise.

Next: [understand AWS IAM](/foundations/aws-iam-basics/).
