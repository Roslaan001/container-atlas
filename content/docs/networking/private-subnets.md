---
title: Containers in private subnets, NAT or VPC endpoints
description: Run Fargate tasks with no public IP address. What happens with no way out, with VPC endpoints and with a NAT gateway, measured, and what each costs.
sidebar:
  order: 1
  label: Private subnets, NAT or endpoints
atlas:
  type: lesson
  services: [Fargate, ECR]
  status: aws-verified
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-20
  level: intermediate
  environment: aws
  aws_region: eu-west-2
  tested_with:
    - Amazon ECS on AWS Fargate, 0.25 vCPU / 512 MiB, image in a private Amazon ECR repository
    - Interface endpoints for ecr.api, ecr.dkr and logs with private DNS, and an S3 gateway endpoint
    - A NAT gateway in a public subnet
    - AWS CLI 2.41.2
  competencies:
    - networking.private.egress
    - networking.endpoints.choose
  references:
    - title: Amazon ECR interface VPC endpoints (AWS PrivateLink)
      url: https://docs.aws.amazon.com/AmazonECR/latest/userguide/vpc-endpoints.html
    - title: NAT gateways
      url: https://docs.aws.amazon.com/vpc/latest/userguide/vpc-nat-gateway.html
    - title: Gateway endpoints for Amazon S3
      url: https://docs.aws.amazon.com/vpc/latest/privatelink/vpc-endpoints-s3.html
    - title: AWS PrivateLink pricing
      url: https://aws.amazon.com/privatelink/pricing/
    - title: Amazon VPC pricing (NAT gateways)
      url: https://aws.amazon.com/vpc/pricing/
  known_limitations:
    - Measured twice in eu-west-2, on 2026-11-20 and 2026-11-21, with the same results with one subnet in one Availability Zone (evidence/ecs-private-subnets in the repository). Production setups use at least two, which doubles the hourly endpoint and NAT charges.
    - Prices are from the AWS Price List API for eu-west-2 on 2026-11-20.
---

Every lab on this site gives its tasks public IP addresses, because it's the cheapest way to let them pull images and send logs. Production workloads usually run in **private subnets** instead: no public address, no route from the internet. But the task still has to reach AWS services before your code even starts. Here's what that takes.

## What a Fargate task needs before your code runs

To start a task whose image is in a private ECR repository and whose logs go to CloudWatch, Fargate must reach:

- **ECR's API** (`ecr.api`), to get a registry login,
- **ECR's registry** (`ecr.dkr`), to read the image manifest,
- **Amazon S3**, where ECR stores the image layers,
- **CloudWatch Logs** (`logs`), for the `awslogs` driver,
- plus anything else the task definition references at startup, such as Secrets Manager.

## What we measured

The same task, in a private subnet, three ways:

| Outbound path | Result | Could the app reach the internet? |
|---|---|---|
| **None** | `TaskFailedToStart` after **302 s** | It never started |
| **VPC endpoints** for ECR (API and registry), CloudWatch Logs, and an S3 gateway endpoint | Started and logged normally | **No**: `example.com` and `pypi.org` both failed |
| **A NAT gateway** and a default route | Started and logged normally | **Yes**: both reached |

With no path out, the task failed before pulling anything:

```text
stopCode:      TaskFailedToStart
stoppedReason: ResourceInitializationError: unable to pull secrets or registry auth: The task cannot pull registry auth
               from Amazon ECR: There is a connection issue between the task and Amazon ECR. Check your task network
               configuration. operation error ECR: GetAuthorizationToken, exceeded maximum number of attempts, 3, …
```

Five minutes to fail, with no logs, because the logs couldn't get out either. The [image pull incident](/incidents/image-pull-failures/) shows the same error.

With endpoints, the task's own output:

```text
task started: image pulled, logs delivered
reach https://example.com/: failed after 16.1s (URLError)
reach https://pypi.org/simple/: failed after 32.0s (URLError)
```

With the NAT gateway:

```text
task started: image pulled, logs delivered
reach https://example.com/: ok
reach https://pypi.org/simple/: ok
```

The S3 gateway endpoint doesn't appear as a network interface. It appears as a route to S3's prefix list in the subnet's route table:

```text
10.99.4.0/24   local
pl-7ca54015    vpce-064a92d816b60680b
```

## Endpoints or NAT?

| | VPC endpoints | NAT gateway |
|---|---|---|
| What the task can reach | Only the AWS services you create endpoints for | Anything on the internet, including AWS services |
| Price in eu-west-2 | **US$0.011 per hour per interface endpoint per AZ**, plus US$0.01 per GB. S3 and DynamoDB gateway endpoints are free | **US$0.05 per hour per NAT gateway**, plus US$0.05 per GB |
| This setup, one AZ | 3 interface endpoints = US$0.033 per hour | US$0.05 per hour, plus a public IPv4 address at US$0.005 |
| Time to create (two runs) | 49 s and 59 s for all four | 124 s and 113 s |
| Good for | Workloads that only call AWS services; tighter security | Workloads that call third-party APIs or package registries |

The per-GB price often decides it. Pulling large images through a NAT gateway costs US$0.05 per GB, while through the S3 gateway endpoint (where ECR keeps the layers) it costs nothing. Many teams use **both**: endpoints for ECR, S3 and Logs, and a NAT gateway only for the traffic that really has to reach the internet.

Prices from the AWS Price List API for eu-west-2, 2026-11-20. Multiply the hourly charges by the number of Availability Zones you use.

## Checklist

- List what the task needs **at startup**: image registry, logs, secrets, parameters.
- For endpoints: turn on **DNS hostnames** in the VPC and **private DNS** on the endpoints, and let the endpoints' security group accept HTTPS from the tasks.
- Add the **S3 gateway endpoint** whenever you use ECR. It's free, and it's where the image layers come from.
- Expect a **missing path to fail slowly** (five minutes here) and silently. Check `stoppedReason`, not the logs.
