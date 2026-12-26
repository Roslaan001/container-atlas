---
title: Diagnose DNS, HTTP and TLS
description: Use name lookup and HTTP client evidence to separate DNS, transport, TLS and application failures.
sidebar:
  order: 8
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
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
    - title: RFC 9525 — Service Identity in TLS
      url: https://www.rfc-editor.org/rfc/rfc9525.html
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

DNS is a distributed naming system. A records hold IPv4 addresses, and AAAA records hold IPv6 addresses. A client typically asks a configured recursive resolver, which can answer from its cache or query other DNS servers. Local name-service settings can also add a search suffix to a short name or use a hosts file. Applications may cache results or use a different resolver from a command-line tool.

```sh
getent ahosts example.com
```

On Linux, `getent` asks the host's configured name service for addresses. If installed, `dig example.com A` and `dig example.com AAAA` make DNS queries for those individual record types. Compare results from the same environment as the affected application, since local name-service settings can explain a difference.

## HTTP and HTTPS

HTTP defines request and response semantics. Common methods include GET for retrieval and POST for submitting data; the server's behavior is application-specific. A status such as 404 is an HTTP response, which means the client reached an HTTP-speaking endpoint. It does not mean every backend dependency is healthy.

```sh
curl -v --connect-timeout 3 --max-time 10 https://example.com/
```

Verbose output shows connection details, including TLS negotiation, and displays the HTTP response headers if the server responds. `--connect-timeout` bounds the connection phase, including DNS and TLS when applicable. `--max-time` bounds the whole transfer. A proxy can change which connection you see. Redact cookies, authorization headers and tokens before sharing output.

For HTTPS, TLS encrypts traffic in transit to protect confidentiality and integrity, while the client validates the certificate chain against its trust store and checks that the certificate matches the hostname it intended to reach. A valid certificate establishes server identity for that connection. Application health and security require their own checks. Keep certificate verification enabled while troubleshooting—do not use `curl -k` (`--insecure`) as a fix—so a trust or hostname failure remains visible.

## Troubleshooting and exercise

- Name-resolution error: check the configured resolver and record type.
- Refused: check the selected IP, route and listener.
- Timeout: check routes, filtering, remote health and timeout location.
- Certificate error: inspect the hostname, validity interval, trust chain and system clock.
- HTTP error status: inspect the response and application logs. curl normally returns exit status `0` for a completed transfer even when the server responds with `404`. With `--fail`, an HTTP error such as `404` results in exit status `22`.

For the exercise, compare the output of `getent ahosts example.com` with the verbose curl command above. Record the returned address, where curl actually connected, whether certificate verification succeeded, and the HTTP status if present. If a stage fails, use the earliest failure to choose your next check.

Next: [navigate an AWS account and CLI safely](/foundations/aws-accounts-and-cli/).
