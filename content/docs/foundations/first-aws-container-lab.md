---
title: Before your first AWS container lab
description: Set up safe AWS access, choose a Region, understand cost alerts, and pick a first low-cost container lab.
sidebar:
  order: 0
  label: Before your first AWS lab
atlas:
  type: lesson
  status: draft
  last_reviewed: 2026-11-26
  level: beginner
  environment: conceptual
  competencies:
    - foundations.aws.prepare-lab
  references:
    - title: AWS CLI authentication and access credentials
      url: https://docs.aws.amazon.com/cli/latest/userguide/cli-chap-authentication.html
    - title: Configure IAM Identity Center credentials for the AWS CLI
      url: https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sso.html
    - title: Use AWS CloudShell to work with AWS services
      url: https://docs.aws.amazon.com/cloudshell/latest/userguide/working-with-aws-cli.html
    - title: Managing your costs with AWS Budgets
      url: https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-managing-costs.html
---

This guide is for learners who are new to AWS. It gets you ready to run a container lab without using production resources or granting broad access. It does not replace your organization's account and security instructions.

If containers are new to you too, start with [What a container is](/foundations/what-is-a-container/) and [Images, layers and platforms](/foundations/images-layers-platforms/). Those lessons run locally and do not create AWS resources.

Don't have an AWS account yet? Follow the complete [local container path](/paths/#no-aws-path) first. It uses no AWS resources or AWS account.

## 1. Use an account meant for learning

- Use a dedicated sandbox account when you can. Do not run labs in a production account.
- If your AWS account belongs to an organization, ask its administrator for a lab role or permission set. Do not try to work around a permission error by requesting full administrator access.
- Do not use the root user for labs, and do not create root access keys. Keep AWS credentials out of source files, shell history, screenshots and chat.

## 2. Know how you will sign in

You can use **AWS CloudShell** from the AWS Management Console, where the AWS CLI is already installed and uses the permissions of your signed-in identity. Or install **AWS CLI v2** on your computer and use the sign-in method assigned to your account.

For accounts using IAM Identity Center, the CLI can use short-lived credentials and refresh them through a browser sign-in:

```bash
aws configure sso --profile atlas-lab
aws sso login --profile atlas-lab
```

Use the start URL, Region and account role supplied by your administrator. If your account uses another approved sign-in method, follow that setup instead; do not create long-lived access keys just to get a lab working.

## 3. Confirm the account and Region before creating anything

Every AWS lab lists the Region it uses and the permissions it needs. Confirm the account and Region before running its commands. In CloudShell, AWS CLI commands use the credentials of the identity signed in to the console. Set the Region for the lab, and leave `AWS_PROFILE` unset so it does not select a profile from another environment:

```bash
unset AWS_PROFILE
export AWS_REGION=eu-west-2
export AWS_DEFAULT_REGION="$AWS_REGION"
aws sts get-caller-identity
aws configure list
```

In a local terminal using the IAM Identity Center profile from the previous step, set that profile's Region instead:

```bash
export AWS_PROFILE=atlas-lab
export AWS_REGION=eu-west-2
aws configure set region "$AWS_REGION" --profile "$AWS_PROFILE"
aws sts get-caller-identity
aws configure list
```

Check that the returned account and Region are the ones you intended. Stop if they are not. The account ID in the identity response is not a credential, but redact it before sharing screenshots or logs publicly.

## 4. Set a cost alert and understand its limits

Read [the lab safety standard](/about/lab-safety/) and set an AWS Budget alert at an amount you would notice. An alert is a warning; it does not cap spending or stop resources, and cost data can arrive with a delay. Each lab also shows its estimated cost, hourly cost if left running, resource list and cleanup check. Read those before deploying.

If your account role cannot create a budget, ask the account administrator to set one or use a managed sandbox with spending controls.

## 5. Start with a small lab

First, complete the local [container](/foundations/what-is-a-container/) and [image](/foundations/images-layers-platforms/) lessons if you have not used Docker or Podman.

For your first AWS lab, try [pushing an immutable image to Amazon ECR](/ecr/immutable-image-lab/). It creates a small image repository, has an estimated cost below US$0.01, and does not create compute, a cluster, or a load balancer. It still requires AWS CLI access, the listed ECR permissions, and Docker or Podman. Check the status on the lab page before you start; draft pages have not passed independent review.

Before moving to EKS or ROSA labs, learn the AWS IAM and VPC concepts those labs require. Start with the [AWS networking guides](/networking/) and [security guides](/security/). Cluster labs can keep charging for control planes, worker instances, storage and load balancers while they run. Compare every lab's cost card before choosing one.

When you're ready, choose a role in the [learning paths](/paths/) or open a service roadmap.

## Quick checklist

- [ ] I am using a sandbox account or an account role approved for labs.
- [ ] I know which AWS account, profile and Region my commands will use.
- [ ] I have an alert set and understand it will not stop spending.
- [ ] I read the lab's prerequisites, permissions, cost and cleanup steps.
- [ ] I will run the cleanup command and its verification before finishing.
