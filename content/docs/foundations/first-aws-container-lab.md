---
title: Before your first AWS container lab
description: Set up safe AWS access, choose a Region, understand cost alerts, and pick a first low-cost container lab.
sidebar:
  order: 0
  label: Before your first AWS lab
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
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
    - title: Configuring environment variables for the AWS CLI
      url: https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-envvars.html
    - title: AWS STS get-caller-identity
      url: https://docs.aws.amazon.com/cli/latest/reference/sts/get-caller-identity.html
    - title: IAM security best practices
      url: https://docs.aws.amazon.com/IAM/latest/UserGuide/best-practices.html
    - title: Managing your costs with AWS Budgets
      url: https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-managing-costs.html
  known_limitations:
    - This conceptual guide's AWS CLI commands were checked for Bash syntax and reviewed against AWS documentation rather than executed in a live account; sign-in flows and organization policies vary.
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

Use the start URL, IAM Identity Center Region and account role supplied by your administrator. The IAM Identity Center Region is where you sign in. The lab's Region is where you deploy resources, and it can differ. If your account uses another sign-in method, follow the setup your administrator provides; avoid creating long-lived IAM user access keys just to get a lab working.

## 3. Confirm the account and Region before creating anything

Every AWS lab lists its Region and required permissions. Run the checks in the same terminal you will use for the lab. The Bash examples use `eu-west-2`, the Region of the ECR lab below. In a new CloudShell session, start with the console sign-in and set the lab Region.

```bash
unset AWS_PROFILE
export AWS_REGION=eu-west-2
export AWS_DEFAULT_REGION="$AWS_REGION"
aws sts get-caller-identity
aws configure list
```

In a local Bash terminal, use the IAM Identity Center profile from the previous step. Clear any previously exported credential values in this shell so they cannot override the named profile.

```bash
unset AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_SESSION_TOKEN
export AWS_PROFILE=atlas-lab
export AWS_REGION=eu-west-2
export AWS_DEFAULT_REGION="$AWS_REGION"
aws sts get-caller-identity
aws configure list
```

Check the account ID and role in the `get-caller-identity` output, and check the effective Region in `aws configure list`. Proceed only when all three match your lab setup. Check any explicit `--region` or `--profile` options in the lab commands because they can override these defaults. Keep the credential and identity output private when sharing terminal logs or screenshots.

## 4. Set a cost alert and understand its limits

Read [the lab safety standard](/about/lab-safety/) and set an AWS Budget alert at an amount you would notice. An alert is a warning; it does not cap spending or stop resources, and cost data can arrive with a delay. Each lab also shows its estimated cost, hourly cost if left running, resource list and cleanup check. Read those before deploying.

If your account role cannot create a budget, ask the account administrator to set one or use a managed sandbox with spending controls.

## 5. Start with a small lab

First, complete the local [container](/foundations/what-is-a-container/) and [image](/foundations/images-layers-platforms/) lessons if you have not used Docker or Podman.

For your first AWS lab, try [pushing an immutable image to Amazon ECR](/ecr/immutable-image-lab/). Its only AWS resource is a private image repository that holds the small sample images. The lab estimates less than US$0.01 for the sample image and up to an hour of storage in `eu-west-2`. Use a terminal with AWS CLI v2 and a working Docker or Podman installation, and check the lab's permission list and cost card before you start.

Before moving to EKS or ROSA, read [AWS concepts behind the container labs](/foundations/aws-concepts-for-container-labs/) for IAM roles, VPC paths and CloudFormation. Cluster labs can keep charging for control planes, worker instances, storage and load balancers while they run. Compare every lab's cost card before choosing one.

When you're ready, choose a role in the [learning paths](/paths/) or open a service roadmap.

## Quick checklist

- [ ] I am using a sandbox account or an account role approved for labs.
- [ ] I know which AWS account, profile and Region my commands will use.
- [ ] I have an alert set and understand it will not stop spending.
- [ ] I read the lab's prerequisites, permissions, cost and cleanup steps.
- [ ] I will run the cleanup command and its verification before finishing.
