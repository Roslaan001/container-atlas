---
title: AWS concepts behind the container labs
description: Understand the IAM identities, VPC paths, CloudFormation stacks and cost signals that AWS container labs assume.
sidebar:
  order: 1
  label: AWS concepts for labs
atlas:
  type: lesson
  status: draft
  last_reviewed: 2026-12-05
  level: beginner
  environment: conceptual
  competencies:
    - foundations.aws.prepare-lab
    - foundations.aws.iam
    - foundations.aws.vpc
    - foundations.aws.building-blocks
  references:
    - title: IAM best practices
      url: https://docs.aws.amazon.com/IAM/latest/UserGuide/best-practices.html
    - title: What is Amazon VPC?
      url: https://docs.aws.amazon.com/vpc/latest/userguide/what-is-amazon-vpc.html
    - title: Security groups for your VPC
      url: https://docs.aws.amazon.com/vpc/latest/userguide/vpc-security-groups.html
    - title: Troubleshooting CloudFormation
      url: https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/troubleshooting.html
    - title: AWS service quotas
      url: https://docs.aws.amazon.com/servicequotas/latest/userguide/intro.html
---

The [first AWS lab guide](/foundations/first-aws-container-lab/) covers account choice, sign-in, CLI setup, Region checks, budgets and cleanup. This page explains the AWS concepts those setup steps rely on, so that an IAM or networking error is something you can investigate rather than a reason to request broad access.

You can read this before using AWS. When you are ready to run a lab, follow its own prerequisites and the [lab safety standard](/about/lab-safety/).

## 1. One deployment can involve several identities

An AWS container deployment does not act as one identity from beginning to end. Keep these identities separate:

| Identity | What it does | Example |
|---|---|---|
| **Your lab identity** | Calls AWS APIs to create, inspect and delete the lab resources. | The role or permission set assigned by your administrator, or the identity used in CloudShell. |
| **Service or execution role** | Lets an AWS service perform work on your behalf. | ECS uses a task execution role to pull an image and send logs; Elastic Beanstalk also needs service and instance roles. |
| **Workload role** | Gives the application running in the container permission to call AWS services. | A task or pod role that permits access to one S3 bucket. |

These roles answer different questions: **who deploys the lab, what must the platform do to start it, and what may the application do after it starts?** A denied image pull often concerns the service's execution identity; an application failing to read S3 often concerns its workload identity. The [ECS IAM guide](/ecs/security-iam/) and [EKS Pod Identity guide](/eks/pod-identity/) show those distinctions in context.

When AWS returns `AccessDenied`, record the action, resource and identity named in the error. Check the lab's permission list and ask the account administrator about that specific permission. Do not switch to the root user or attach administrator access to make the error go away. Some labs also need permission to create a service-linked role; the lab should say so where it applies.

## 2. A VPC is the network boundary, not a single subnet

Most AWS container labs place resources inside a **VPC**. A VPC belongs to one Region; its subnets belong to individual Availability Zones. Tasks, pods, load balancers and endpoints get network interfaces in subnets, subject to the routes and security groups around them.

For each lab, find these details in its architecture and resource list:

- **Subnet and route:** a subnet is called public when its route table has a path to an internet gateway; a private subnet has no direct route to an internet gateway, though it may use a NAT gateway for outbound internet access. A public IP alone does not create a route, and a route alone does not open a security group.
- **Security group:** a stateful network filter attached to an interface. Inbound and outbound rules decide which connections can start. A load balancer and an application task commonly use different groups so the task accepts traffic from the load balancer rather than from every internet address.
- **Outbound path:** a private task that must reach a public service needs a path, often a NAT gateway or service-specific VPC endpoints. ECR image pulls also need access to the S3 service that stores image layers. A missing route or endpoint can look like an image or application failure.

Start with the local [networking basics lesson](/foundations/networking-basics/), then use [private subnets, NAT and VPC endpoints](/networking/private-subnets/) when a lab includes private networking. The latter explains the cost and trade-offs; a NAT gateway can keep charging while idle.

## 3. CloudFormation gives a lab a lifecycle

Many Atlas labs create a CloudFormation stack. Treat the stack as the lab's deployment boundary: read its resource inventory before creation, and use its provided cleanup and verification steps when finished. AWS services can create supporting resources on the stack's behalf, so the lab's verification matters even after stack deletion succeeds.

If deployment fails, inspect the stack's **Events** and find the first failed resource and its status reason. A permission denial, a quota limit, and a template or configuration error require different fixes. If rollback or deletion fails, follow the lab's recovery notes and the [CloudFormation troubleshooting guide](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/troubleshooting.html); do not assume that a failed command left nothing behind.

The account also has service quotas, such as limits on VPCs or compute capacity. A quota error is not fixed by changing IAM permissions. The [lab safety standard](/about/lab-safety/) calls out a VPC quota that can affect labs; check existing resources and avoid running multiple VPC-creating labs at once.

## Before you start

- [ ] I completed [Before your first AWS container lab](/foundations/first-aws-container-lab/) and confirmed the intended account and Region.
- [ ] I can explain which identity deploys the lab, which role starts the workload, and which role the application uses.
- [ ] I know which subnet the workload uses and what route it needs for image pulls or outbound requests.
- [ ] I know where the lab lists cost, permissions, created resources, cleanup and cleanup verification.
- [ ] If something fails, I will inspect the specific AWS error or CloudFormation event before changing permissions or retrying.

