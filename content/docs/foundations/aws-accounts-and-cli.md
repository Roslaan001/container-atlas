---
title: Navigate an AWS account and CLI safely
description: Understand accounts, Regions, the Management Console and AWS CLI identity before changing cloud resources.
sidebar:
  order: 10
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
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
    - title: AWS CLI environment variables and precedence
      url: https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-envvars.html
    - title: GetCallerIdentity API
      url: https://docs.aws.amazon.com/STS/latest/APIReference/API_GetCallerIdentity.html
  known_limitations:
    - CLI output and authentication setup depend on AWS CLI version and organization policy. The optional identity lookup is read-only and uses an existing sandbox profile.
---

## Learning objectives

- Distinguish an AWS account, a Region and an identity.
- Locate a service in the Management Console without confusing browser session with CLI credentials.
- Verify the active AWS CLI identity and profile before any operation.

## Account and Region

An AWS account is a security and billing boundary. Organizations can group accounts and apply policies, but do not assume two accounts share identities or resources. A Region is a geographic service area; resources are often regional, while some account-level settings and services have different scopes.

The Management Console is a browser interface authenticated through its own session. To orient yourself, check the account menu in the upper-right, use the service search to open a service, and confirm the selected Region in the Region selector before reviewing resources. Console layouts change; verify the current account and Region on each service page. The CLI is a separate command-line client whose credentials may come from a role, IAM Identity Center, environment, shared config or another provider. Signing into the console does not guarantee the CLI is configured for the same account.

## Verify before you act

Run `aws --version` to check the installed CLI. If you have a provisioned sandbox profile, substitute its name for `training` and run these checks:

```sh
aws configure list --profile training
aws sts get-caller-identity --profile training
```

`configure list` shows where settings came from, including the effective Region when one is configured. `get-caller-identity` uses the active credentials to return the account ID and principal ARN. It requires valid credentials, including a current sign-in for profiles that use IAM Identity Center. Keep configuration and identity output private unless you have redacted it.

Before a create, update or delete command, check the profile, account, Region, resource name, estimated charge and cleanup plan. Prefer read-only `describe` or `list` commands while learning. Never paste access keys into a lesson, terminal transcript or repository.

## Cost, mistakes and exercise

Regions can have different prices and service availability. `aws configure get region --profile training` reads the saved profile setting. Environment variables can override that setting. Check the effective value with `aws configure list --profile training` and pass `--region` on regional service commands when you need to pin the target. Use the identity check to confirm which principal signed the request, then check its permissions for the operation you intend to run.

For the exercise, compare the effective Region and caller identity with the values you expect for your sandbox. If you have no sandbox profile, inspect `aws --version` and use the CLI configuration guide to identify where the profile and Region would come from. Creating credentials and provisioning resources are outside the exercise.

Next: [understand AWS IAM](/foundations/aws-iam-basics/).
