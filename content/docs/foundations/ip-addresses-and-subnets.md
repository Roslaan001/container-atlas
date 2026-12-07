---
title: Read IP addresses and subnets
description: Understand IPv4, IPv6, CIDR prefixes and the public/private distinction used in cloud networks.
sidebar:
  order: 7
atlas:
  type: lesson
  status: draft
  last_reviewed: 2026-12-07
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
  known_limitations:
    - This lesson introduces CIDR arithmetic; use a trusted calculator for production network plans and check overlap across all connected networks.
---

## Learning objectives

- Read an IPv4 or IPv6 address with a prefix length.
- Recognize the RFC 1918 private IPv4 ranges.
- Determine whether two IPv4 addresses are inside the same stated CIDR block.

## Addresses and prefixes

IPv4 addresses contain 32 bits, commonly written as four decimal octets, such as `192.0.2.17`. IPv6 addresses contain 128 bits and are written in hexadecimal groups, for example `2001:db8::17`. The `2001:db8::/32` block is reserved for documentation examples.

CIDR notation appends a prefix length. `192.0.2.0/24` means the first 24 bits identify the network; the remaining 8 bits vary within the range. In this example, addresses from `192.0.2.0` through `192.0.2.255` share that prefix. Real subnets may reserve addresses for network or broadcast functions depending on the technology; AWS also reserves addresses within each subnet, so do not equate address count with usable host count.

Private IPv4 ranges defined by RFC 1918 are `10.0.0.0/8`, `172.16.0.0/12` and `192.168.0.0/16`. Private means not globally routed as ordinary public IPv4 space; it does not mean trusted. IPv6 has multiple address scopes and does not use IPv4 NAT assumptions in the same way.

## Example reasoning

For `10.4.8.0/21`, the prefix is 21 bits, leaving 11 host bits. The range spans eight contiguous `/24` blocks because a `/21` is three bits shorter than `/24`. To check a particular address, compare its network prefix, not just the first octet. Network calculators are useful, but understand the output and verify the plan does not overlap with VPN, peering or on-premises ranges.

```sh
ip -brief address
ip route get 10.4.9.12
```

`ip address` shows local interface addresses; `ip route get` asks the kernel which route it would use for a destination. Exact output depends on the host and is intentionally not fabricated here.

## Mistakes, exercise and security

- “Private” is not synonymous with encrypted, authenticated or safe.
- A public IP does not itself open a firewall or create a route.
- Subnet overlap can make routing ambiguous and is difficult to fix after deployment.
- IPv6 is not simply IPv4 with longer dotted notation; use IPv6-aware tools and policy.

Exercise: decide whether `10.4.9.12` belongs to `10.4.8.0/21`, and list the first and last address in the mathematical range. Then use a reputable CIDR calculator to check your reasoning. Do not paste internal address plans into untrusted websites.

Next: [diagnose DNS, HTTP and TLS](/foundations/dns-http-tls/).
