---
title: Diagnose DNS, HTTP and TLS
description: Use name lookup and HTTP client evidence to separate DNS, transport, TLS and application failures.
sidebar:
  order: 8
atlas:
  type: lesson
  status: draft
  last_reviewed: 2026-12-07
  level: beginner
  environment: conceptual
  competencies: [foundations.networking.dns-http-tls]
  references:
    - title: RFC 1034 — Domain Names, Concepts and Facilities
      url: https://www.rfc-editor.org/rfc/rfc1034
    - title: RFC 9110 — HTTP Semantics
      url: https://www.rfc-editor.org/rfc/rfc9110
    - title: RFC 8446 — TLS 1.3
      url: https://www.rfc-editor.org/rfc/rfc8446
    - title: curl man page
      url: https://curl.se/docs/manpage.html
  known_limitations:
    - Resolver and curl output differs by operating system, library, DNS configuration and protocol negotiation.
---

## Learning objectives

- Explain what DNS records do and why lookup is distinct from connectivity.
- Read HTTP status codes and distinguish them from DNS, TCP and TLS failures.
- Describe what TLS certificates validate and what HTTPS does not guarantee.

## DNS first

DNS is a distributed naming system. A resolver follows configured search domains and recursive resolvers to obtain records such as A (IPv4) or AAAA (IPv6). An application may cache results, use a local stub resolver, or use a different library path from a command-line tool.

```sh
getent ahosts example.com
```

The command asks the host's name service for addresses. A missing result can mean no matching record, resolver trouble or local configuration; compare with `dig example.com A` if installed, and inspect the resolver configuration before changing it.

## HTTP and HTTPS

HTTP defines request and response semantics. Common methods include GET for retrieval and POST for submitting data; the server's behavior is application-specific. A status such as 404 is an HTTP response, which means the client reached an HTTP-speaking endpoint. It does not mean every backend dependency is healthy.

```sh
curl -v --connect-timeout 3 https://example.com/
```

Verbose output shows resolution, connection and TLS negotiation details, followed by the HTTP response if the request succeeds. Redact cookies, authorization headers and tokens before sharing output.

TLS provides a protected channel and, when certificate validation succeeds, authenticates the server name against a certificate chain trusted by the client. HTTPS does not prove the website is honest, the application is secure, or a request should be trusted. Do not use `curl -k` as a fix: it disables certificate verification and can hide an active interception or wrong endpoint.

## Troubleshooting and exercise

- Name-resolution error: check the configured resolver and record type.
- Refused: check the selected IP, route and listener.
- Timeout: check routes, filtering, remote health and timeout location.
- Certificate error: inspect the hostname, validity interval, trust chain and system clock.
- HTTP error status: inspect response headers/body and server-side application logs.

Exercise: compare `getent ahosts example.com` and `curl -I https://example.com/`; record which stages each command demonstrates. A successful DNS result alone does not prove a TLS connection.

Next: [navigate an AWS account and CLI safely](/foundations/aws-accounts-and-cli/).
