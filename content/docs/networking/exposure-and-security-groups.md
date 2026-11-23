---
title: Expose only the load balancer, and connect services by security group
description: Put an ECS service in private subnets behind a public load balancer, and let other services reach it by naming their security group instead of IP ranges. Measured on Fargate.
sidebar:
  order: 2
  label: Load balancer only, security groups
atlas:
  type: lesson
  services: [Fargate]
  status: aws-verified
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-20
  level: intermediate
  environment: aws
  aws_region: eu-west-2
  tested_with:
    - Amazon ECS on AWS Fargate, tasks with no public IP address in two private subnets
    - An internet-facing Application Load Balancer in two public subnets; a NAT gateway for outbound traffic
    - AWS CLI 2.41.2
  competencies:
    - networking.exposure.load-balancer-only
    - networking.sg.service-to-service
  references:
    - title: Security group rules (referencing other security groups)
      url: https://docs.aws.amazon.com/vpc/latest/userguide/security-group-rules.html
    - title: Amazon ECS task networking for Fargate (awsvpc)
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/fargate-task-networking.html
    - title: Security groups for your Application Load Balancer
      url: https://docs.aws.amazon.com/elasticloadbalancing/latest/application/load-balancer-update-security-groups.html
  known_limitations:
    - Measured twice in eu-west-2, on 2026-11-20 and 2026-11-21, with the same results (evidence/ecs-exposure-sg in the repository).
    - The clients ran in the same VPC. Reaching a service in another VPC or account needs peering, Transit Gateway or PrivateLink as well, which this page doesn't cover.
---

Every Fargate task gets its own network interface, and with it its own **security group**. That makes two good habits easy: only the load balancer faces the internet, and each service accepts traffic only from the services that need it, named by security group rather than by IP address.

## The setup

```text
internet ──► load balancer (public subnets, SG "lb": 80 from anywhere)
                   │
                   ▼
             api task (private subnets, no public IP, SG "api": 8080 from SG "lb")

client task (private subnets, SG "client")      other task (private subnets, SG "other")
```

The tasks reach the internet only outbound, through a NAT gateway; see [private subnets](/networking/private-subnets/).

## Only the load balancer is exposed

```text title="From the internet"
curl http://atlas-ecs-Lb-….eu-west-2.elb.amazonaws.com/   →   api: ok   HTTP 200
```

```json title="The api task's network interface"
{ "PrivateIp": "10.99.6.246", "PublicIp": null, "SecurityGroups": ["…-ApiSg-…"] }
```

The task has **no public IP address**, so nothing on the internet can address it at all. Its only inbound rule allows TCP 8080 from the **load balancer's security group**:

```text title="The api security group's inbound rules"
tcp   8080   8080   sg-0eae5343e8d942d09 (the load balancer's group)
```

## Other services, by security group

A client task in the same private subnets tried the api directly and through the load balancer, three times as the rules changed:

| Step | Client's security group | `http://10.99.6.246:8080/` (direct) | Through the load balancer |
|---|---|---|---|
| Before any rule | `client` | **Timed out after 5.1 s** | `api: ok` |
| After adding "8080 from `client`" to the api's group | `client` | **`api: ok` in 0.1 s** | `api: ok` |
| Same rule in place | `other` | **Timed out after 5.1 s** | `api: ok` |

The rule we added:

```bash
aws ec2 authorize-security-group-ingress --group-id <api SG> --ip-permissions \
  'IpProtocol=tcp,FromPort=8080,ToPort=8080,UserIdGroupPairs=[{GroupId=<client SG>,Description=client service}]'
```

Three things to notice:

- **A blocked connection times out; it isn't refused.** Security groups drop the traffic silently, so the client waits for its own timeout (5 seconds here). A long hang followed by a timeout is the signature of a security group or routing problem, not of a stopped application.
- **The rule names the client's group, not its addresses.** Fargate tasks get new IP addresses every time they start, so IP-based rules break or become too broad. The group-based rule kept working for a brand-new client task, and still refused a task in another group in the same subnets.
- **The load balancer path stayed open to everyone.** Anything that can reach a public load balancer can call the api through it. For service-to-service traffic that should stay inside the VPC, call the service directly (as here) or use an **internal** load balancer with its own security group.

> [!TIP]
> **Managed Ingress with Amazon ECS Gateway**: For microservices architectures where managing individual ALBs, target groups, and listener rules per service introduces administrative bottlenecks and cost overhead, Amazon ECS Gateway allows multiple services (up to 25 services per ALB) to share a managed Application Load Balancer via host-based routing. See the [ECS Gateway ingress architecture](/ecs/architecture/#6-ingress-architectures-application-load-balancers-ecs-gateway-and-express-mode) for details.

## Checklist

- Tasks in **private subnets** with `assignPublicIp` **disabled**; the load balancer in public subnets.
- The service's security group allows its port **from the load balancer's security group**, not from `0.0.0.0/0` or the VPC range.
- Each caller gets its **own security group**, and the service allows it by name.
- When a call hangs and then times out, check security groups and routes before the application.
