---
title: Trace traffic through an AWS VPC
description: Connect subnets, routes, gateways and firewall rules into a simple AWS network path.
sidebar:
  order: 12
atlas:
  type: lesson
  status: draft
  last_reviewed: 2026-12-07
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
  known_limitations:
    - AWS reserves addresses within each IPv4 subnet; exact usable capacity and service behavior should be checked against current VPC documentation.
---

## Learning objectives

- Describe the relationship between a VPC, subnet, route table and Availability Zone.
- Trace outbound traffic from a private subnet and explain return traffic.
- Distinguish security groups from network ACLs and routing.

## VPC building blocks

A VPC is a logically isolated network in one Region. A subnet is a range of VPC addresses in one Availability Zone. Each subnet is associated with a route table. Routes determine the next hop for matching destinations; a route is not itself a firewall permission.

A route to an internet gateway supports internet routing for resources with appropriate public addressing and policy. A private subnet commonly sends selected outbound IPv4 traffic through a NAT gateway in a public subnet; NAT does not make the private resource directly addressable from the internet. NAT gateways have hourly and data processing charges, so account for them in estimates and clean up lab resources.

Security groups are stateful filters attached to network interfaces/resources: response traffic for an allowed flow is tracked. Network ACLs are stateless subnet-level filters, so return traffic often needs separate rules. Both policy layers matter alongside routes, addresses and listeners.

```text
workload ENI → subnet route table → NAT gateway → internet gateway → destination
       ↘ security group and subnet network ACL policy ↙
```

This diagram shows a common outbound path, not every possible VPC topology. VPC endpoints, peering, Transit Gateway, IPv6 and service-specific routing change the path.

## Debug in a fixed order

Check the source address and subnet, associated route table, next-hop state, security-group egress and ingress, network ACL in both directions, destination listener and name resolution. For an inbound public service, also verify public addressing or load-balancer path, listener/target health and response route. A security group cannot compensate for a missing route.

## Common mistakes and safe exercise

- A subnet called “private” is a convention; inspect its routes instead of trusting its name.
- A route to `0.0.0.0/0` does not itself make a resource public.
- Security groups are stateful; network ACLs are stateless.
- Security-group rules can reference other groups, but that is not the same as a CIDR route.

Exercise: draw a private EC2 instance making an outbound HTTPS connection through NAT. Label source and destination, both route tables, and the applicable policy layers. Then trace the response. Do not create a VPC or NAT gateway for this exercise; NAT gateways incur charges.

Next: [choose AWS compute, storage and observability services](/foundations/aws-core-services/).
