---
title: Trace traffic through an AWS VPC
description: Connect subnets, routes, gateways and firewall rules into a simple AWS network path.
sidebar:
  order: 12
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: beginner
  environment: conceptual
  competencies: [foundations.aws.vpc]
  references:
    - title: What is Amazon VPC?
      url: https://docs.aws.amazon.com/vpc/latest/userguide/what-is-amazon-vpc.html
    - title: Subnet route tables
      url: https://docs.aws.amazon.com/vpc/latest/userguide/subnet-route-tables.html
    - title: Security group rules
      url: https://docs.aws.amazon.com/vpc/latest/userguide/security-group-rules.html
    - title: Network ACLs
      url: https://docs.aws.amazon.com/vpc/latest/userguide/vpc-network-acls.html
    - title: NAT gateways
      url: https://docs.aws.amazon.com/vpc/latest/userguide/vpc-nat-gateway.html
    - title: How route priority works
      url: https://docs.aws.amazon.com/vpc/latest/userguide/route-tables-priority.html
  known_limitations:
    - AWS reserves addresses within each IPv4 subnet; exact usable capacity and service behavior should be checked against current VPC documentation.
---

## Learning objectives

- Describe the relationship between a VPC, subnet, route table and Availability Zone.
- Trace outbound traffic from a private subnet and explain return traffic.
- Distinguish security groups from network ACLs and routing.

## VPC building blocks

A VPC is a logically isolated network in one Region. A subnet is a range of VPC addresses in one Availability Zone. Each subnet uses an explicitly associated route table or the VPC's main route table. The most specific matching destination prefix takes precedence. Check traffic permissions separately from the route.

A public subnet has a route to an internet gateway. For direct IPv4 Internet access through that gateway, an instance also needs public IPv4 addressing and the applicable traffic permissions. An instance in a private subnet can send outbound IPv4 traffic through a public NAT gateway. In this example, the NAT gateway sits in a public subnet and has an Elastic IP. The translation supports responses to connections that started inside the VPC. NAT gateways have hourly and data processing charges, so account for them in estimates and clean up lab resources.

Security groups are stateful filters associated with resources such as network interfaces. For a tracked outbound connection, the security group allows the response without a separate ingress rule. Network ACLs are stateless subnet-level filters. If you use restrictive ACLs, allow the outbound traffic and allow the response in the opposite direction, including the client's ephemeral destination port when applicable.

```text
Private workload → private subnet default route → public NAT gateway
                 → public subnet default route → internet gateway → destination
```

On the way back, the internet gateway and NAT gateway reverse the translation so the response can reach the original private address. VPC endpoints, peering and IPv6 use different routes depending on the design.

## Debug in a fixed order

Check the source address and subnet, associated route table, next-hop state, security-group egress and ingress, network ACL in both directions, destination listener and name resolution. For an inbound public service, also verify public addressing or load-balancer path, listener/target health and response route. A security group cannot compensate for a missing route.

## Common mistakes and safe exercise

- A subnet called “private” is a convention; inspect its routes instead of trusting its name.
- A route to `0.0.0.0/0` does not itself make a resource public.
- Security groups are stateful; network ACLs are stateless.
- Security-group rules can reference other groups, but that is not the same as a CIDR route.

Exercise: draw a private EC2 instance making an outbound HTTPS connection through NAT. Label source and destination, both route tables, and the applicable policy layers. Then trace the response. Do not create a VPC or NAT gateway for this exercise; NAT gateways incur charges.

Next: [choose AWS compute, storage and observability services](/foundations/aws-core-services/).
