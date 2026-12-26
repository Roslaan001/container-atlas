---
title: Read IP addresses and subnets
description: Understand IPv4, IPv6, CIDR prefixes and the public/private distinction used in cloud networks.
sidebar:
  order: 7
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: beginner
  environment: conceptual
  competencies: [foundations.networking.ip-subnets]
  references:
    - title: RFC 1918 — Private IPv4 Address Allocation
      url: https://www.rfc-editor.org/rfc/rfc1918
    - title: RFC 4632 — Classless Inter-domain Routing
      url: https://www.rfc-editor.org/rfc/rfc4632
    - title: RFC 4291 — IPv6 Addressing Architecture
      url: https://www.rfc-editor.org/rfc/rfc4291
    - title: RFC 5737 — IPv4 Address Blocks Reserved for Documentation
      url: https://www.rfc-editor.org/rfc/rfc5737.html
    - title: RFC 3849 — IPv6 Address Prefix Reserved for Documentation
      url: https://www.rfc-editor.org/rfc/rfc3849.html
    - title: Amazon VPC subnet CIDR blocks
      url: https://docs.aws.amazon.com/vpc/latest/userguide/subnet-sizing.html
    - title: Linux routing lookup with ip route
      url: https://man7.org/linux/man-pages/man8/ip-route.8.html
  known_limitations:
    - This lesson introduces CIDR arithmetic; use a trusted calculator for production network plans and check overlap across all connected networks.
---

## Learning objectives

- Read an IPv4 or IPv6 address with a prefix length.
- Recognize the RFC 1918 private IPv4 ranges.
- Determine whether two IPv4 addresses are inside the same stated CIDR block.

## Addresses and prefixes

IPv4 addresses contain 32 bits, commonly written as four decimal octets, such as `192.0.2.17`. IPv6 addresses contain 128 bits and are written in hexadecimal groups, for example `2001:db8::17`. The double colon compresses consecutive groups of zeros and can appear once in an address. Both `192.0.2.0/24` and `2001:db8::/32` are reserved for documentation.

CIDR notation appends a prefix length. In `192.0.2.0/24`, the first 24 bits are fixed and the remaining 8 can vary. That gives 256 addresses, from `192.0.2.0` through `192.0.2.255`. The same idea applies to IPv6. The first 64 bits of `2001:db8:1:2::/64` are fixed, so `2001:db8:1:2::17` belongs to it.

Address count tells you the size of the block. Assignable addresses depend on the network. For example, a standard Amazon VPC IPv4 `/24` has 251 assignable addresses because AWS reserves the first four and the last. Check the provider's subnet rules when sizing a deployment.

The three private IPv4 ranges in RFC 1918 are `10.0.0.0/8`, `172.16.0.0/12` and `192.168.0.0/16`. These ranges are intended for private networks and are outside ordinary public Internet routing. They can still be reachable from connected networks such as a VPN. IPv6 has its own addressing and routing rules.

## Example reasoning

For `10.4.8.0/21`, the prefix is 21 bits, leaving 11 bits that can vary. That gives 2,048 addresses across eight contiguous `/24` blocks, from `10.4.8.0` through `10.4.15.255`. The address `10.4.9.12` is inside that range, while `10.4.16.0` starts the next `/21`. When planning a network, check for overlap with VPN, peering and on-premises ranges.

```sh
ip -brief address
ip route get 10.4.9.12
```

`ip address` shows local interface addresses. `ip route get` shows which route the Linux kernel selects for the destination on that machine. It performs a route lookup without sending packets to the destination. CIDR membership tells you whether an address falls in the block. Use routing and connectivity checks to determine reachability.

## Mistakes, exercise and security

- “Private” is not synonymous with encrypted, authenticated or safe.
- A public IP does not itself open a firewall or create a route.
- Subnet overlap can make routing ambiguous and is difficult to fix after deployment.
- IPv6 is not simply IPv4 with longer dotted notation; use IPv6-aware tools and policy.

For the exercise, list the first and last address in `10.4.16.0/21`. Decide whether `10.4.23.255` and `10.4.24.0` belong to it. Check with a local CIDR calculator, such as Python's `ipaddress` module.

Next: [diagnose DNS, HTTP and TLS](/foundations/dns-http-tls/).
