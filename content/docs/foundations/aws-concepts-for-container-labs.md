---
title: AWS concepts behind the container labs
description: Understand the IAM identities, VPC paths, CloudFormation stacks and cost signals that AWS container labs assume.
sidebar:
  order: 1
  label: AWS concepts for labs
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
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
    - title: Amazon ECS task execution IAM role
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task_execution_IAM_role.html
    - title: Amazon ECS task IAM role
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task-iam-roles.html
    - title: What is Amazon VPC?
      url: https://docs.aws.amazon.com/vpc/latest/userguide/what-is-amazon-vpc.html
    - title: Security groups for your VPC
      url: https://docs.aws.amazon.com/vpc/latest/userguide/vpc-security-groups.html
    - title: Amazon ECR interface VPC endpoints
      url: https://docs.aws.amazon.com/AmazonECR/latest/userguide/vpc-endpoints.html
    - title: CloudFormation service role
      url: https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/using-iam-servicerole.html
    - title: Troubleshooting CloudFormation
      url: https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/troubleshooting.html
    - title: CloudFormation DeletionPolicy attribute
      url: https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-attribute-deletionpolicy.html
    - title: Amazon VPC quotas
      url: https://docs.aws.amazon.com/vpc/latest/userguide/amazon-vpc-limits.html
  known_limitations:
    - This conceptual guide was reviewed against AWS documentation rather than executed as a live lab; IAM behavior, VPC endpoints and service quotas vary by service, platform version and Region.
---

The [first AWS lab guide](/foundations/first-aws-container-lab/) covers account choice, sign-in, CLI setup, Region checks, budgets and cleanup. This page explains the AWS concepts those setup steps rely on, so that an IAM or networking error is something you can investigate rather than a reason to request broad access.

You can read this before using AWS. When you are ready to run a lab, follow its own prerequisites and the [lab safety standard](/about/lab-safety/).

## 1. One deployment can involve several identities

An AWS container deployment does not act as one identity from beginning to end. Keep these identities separate:

| Identity | What it does | Example |
|---|---|---|
| **Your lab identity** | Calls AWS APIs to create, inspect and delete the lab resources. | The role or permission set assigned by your administrator, or the identity used in CloudShell. |
| **Service or execution role** | Lets an AWS service perform work on your behalf. | For ECS tasks on Fargate, the task execution role lets the agent pull private ECR images and send logs to CloudWatch Logs. |
| **Workload role** | Gives the application running in the container permission to call AWS services. | A task or pod role that permits access to one S3 bucket. |

Ask who deploys the lab, what the platform does to start it, and what the application may do after it starts. If an ECS task on Fargate gets a permission error pulling its image, check the task execution role and the repository policy. If the application gets a permission error when reading S3, start with the task role or pod identity. The [ECS IAM guide](/ecs/security-iam/) and [EKS Pod Identity guide](/eks/pod-identity/) show those distinctions in context.

When AWS returns `AccessDenied`, record the action, resource and identity named in the error. Check the lab's permission list and ask the account administrator about that specific permission. Do not switch to the root user or attach administrator access to make the error go away. Some labs also need permission to create a service-linked role; the lab should say so where it applies.

## 2. A VPC spans subnets within a Region

Labs that deploy networked workloads often place resources inside a **VPC**. A VPC belongs to one Region, and each subnet belongs to one Availability Zone. Resources such as Fargate tasks, load balancers and interface endpoints use network interfaces in subnets, subject to their routes and security groups.

For each lab, find these details in its architecture and resource list:

- **Subnet and route.** A public subnet has a direct route to an internet gateway. For direct IPv4 internet access, the workload also needs a public IPv4 address and security rules that allow the traffic. A private subnet has no direct route to the internet gateway and can use a public NAT gateway for outbound IPv4 internet access.
- **Security group.** A security group is stateful, so replies to allowed traffic can return automatically. For example, the application task's inbound rule can allow traffic from the load balancer's security group on the application port.
- **Outbound path.** Decide whether the task needs internet access or only private access to specific AWS services. For example, to pull a private ECR image without internet access, an ECS Fargate task on platform version `1.4.0` or later needs both ECR interface endpoints (`ecr.api` and `ecr.dkr`) and an S3 gateway endpoint for the image layers. A missing route or endpoint can surface as an image pull error.

Start with the local [networking basics lesson](/foundations/networking-basics/), then use [private subnets, NAT and VPC endpoints](/networking/private-subnets/) when a lab includes private networking. The latter explains the cost and trade-offs; a NAT gateway can keep charging while idle.

## 3. CloudFormation gives a lab a lifecycle

Many Atlas labs create a CloudFormation stack. CloudFormation normally uses a temporary session based on the caller's credentials, or it uses the service role assigned to the stack. For cleanup, follow the lab's full resource inventory and verification steps. A stack can delete successfully while a resource with a retention policy survives or a service-created resource remains outside the stack.

If deployment fails, open the stack's **Events** and look for a failed resource with a status reason that explains the error. Later cancellation or rollback messages can be consequences of that failure. For a failed stack creation, CloudFormation's [root cause detection](https://docs.aws.amazon.com/AWSCloudFormation/latest/UserGuide/determine-root-cause-for-stack-failures.html) can help identify the relevant event. If rollback or deletion fails, follow the lab's recovery notes and run its cleanup check to see what remains.

When a failure names a quota, check the quota and existing usage in the lab's Region. For example, the default VPC quota is five per Region and can be adjusted. If the lab creates a VPC, count your existing VPCs before starting it.

## Before you start

- [ ] I completed [Before your first AWS container lab](/foundations/first-aws-container-lab/) and confirmed the intended account and Region.
- [ ] I can explain which identity deploys the lab, which role starts the workload, and which role the application uses.
- [ ] I know which subnet the workload uses and what route it needs for image pulls or outbound requests.
- [ ] I know where the lab lists cost, permissions, created resources, cleanup and cleanup verification.
- [ ] If something fails, I will inspect the specific AWS error or CloudFormation event before changing permissions or retrying.
