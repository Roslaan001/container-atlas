---
title: Understand the networking model
description: Follow a request from a name and address through routes, transport ports and an application protocol.
sidebar:
  order: 6
atlas:
  type: lesson
  status: draft
  last_reviewed: 2026-12-07
  level: beginner
  environment: conceptual
  competencies: [foundations.networking.model]
  references:
    - title: RFC 1122 — Requirements for Internet Hosts
      url: https://www.rfc-editor.org/rfc/rfc1122
    - title: RFC 9293 — Transmission Control Protocol
      url: https://www.rfc-editor.org/rfc/rfc9293
    - title: RFC 768 — User Datagram Protocol
      url: https://www.rfc-editor.org/rfc/rfc768
  known_limitations:
    - OSI is a teaching model; real protocols and implementations do not always map neatly to a single layer.
---

## Learning objectives

- Separate what DNS, IP routing, TCP/UDP and an application protocol do.
- Relate the OSI model to the Internet's TCP/IP protocol suite without treating either as a packet trace.
- Use a layer-by-layer checklist when a connection fails.

## A request is a chain

Suppose a browser requests `https://example.com/`. The application first needs an address for the name (usually DNS). IP carries packets toward an address through routes. TCP establishes a byte stream to a destination port, commonly 443 for HTTPS. TLS negotiates encryption and authenticates the server identity. HTTP carries the request and response inside that protected connection.

The destination **IP address** identifies a network interface at the IP layer; a **port** identifies an endpoint chosen by the transport protocol on that host. DNS maps names to records, often including addresses, but successful DNS lookup does not prove the network path works.

OSI names seven teaching layers: physical, data link, network, transport, session, presentation and application. The TCP/IP view commonly groups link, internet, transport and application responsibilities. The models help organize questions; they are not mandatory debugging commands.

## TCP, UDP and ports

TCP provides an ordered byte stream with connection management and retransmission. UDP sends independent datagrams without TCP's delivery or ordering guarantees. Applications decide whether their needs fit one or the other; newer protocols such as QUIC use UDP as a substrate while implementing additional behavior above it.

A listening port is not a firewall rule. The process must bind to an address and port, the route must lead to the host, and intervening policy must permit traffic. A connection refusal often means the destination was reachable but no listener accepted it; a timeout can indicate filtering, routing or an unresponsive endpoint. Neither message proves one unique cause.

## Troubleshoot in order

Ask: did the name resolve? Which address was selected? Is there a route? Can transport connect? Is the expected process listening? Does TLS validate? Does the application return the expected status?

```sh
getent hosts example.com
ip route
ss -lnt
curl -I --connect-timeout 3 https://example.com/
```

These commands are examples. `getent` uses the host's configured name service, `ip route` displays routes, `ss` shows listening TCP sockets, and `curl -I` requests response headers. A successful `curl` checks several layers together; a failure needs more targeted evidence.

## Exercise and security

Draw the request chain and label name, address, route, transport, port, TLS and HTTP. For each failure symptom—name not found, connection refused, timeout, certificate error—name the first evidence you would gather. Avoid scans against systems you do not own.

Next: [read IP addresses and subnets](/foundations/ip-addresses-and-subnets/).
