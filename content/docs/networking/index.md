---
title: Networking
description: Networking for container workloads on AWS. Private subnets, VPC endpoints and NAT, load balancers and security groups, with measured costs.
sidebar:
  order: 0
  label: Overview
atlas:
  type: meta
  status: draft
  last_reviewed: 2026-11-20
---

The labs on this site use public subnets to keep them cheap. Production rarely does. This section covers what changes when tasks have no public addresses, and how services reach each other.

## Pages

| Page | What you'll learn |
|---|---|
| [Containers in private subnets, NAT or VPC endpoints](/networking/private-subnets/) | What a Fargate task needs before your code runs, measured with no path out, with VPC endpoints and with a NAT gateway, and what each costs |
| [Expose only the load balancer, and connect services by security group](/networking/exposure-and-security-groups/) | Tasks with no public address behind a public load balancer, and a service that accepts traffic only from the security groups you name |

## Elsewhere on the site

| Topic | Where it's taught |
|---|---|
| Debugging container connectivity | [Container networking, and reading connection errors](/foundations/networking-basics/) |
| A task that can't reach ECR | [Migration day: three services won't start](/incidents/image-pull-failures/) |
| What NAT gateways and public addresses cost while idle | [Costs that keep running](/cost/idle-costs/) |

The [roadmap](/roadmap/#networking) lists every networking competency and which ones have content.
