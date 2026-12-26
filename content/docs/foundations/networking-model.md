---
title: Understand the networking model
description: Follow a request from a name and address through routes, transport ports and an application protocol.
sidebar:
  order: 6
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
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
    - title: RFC 9114 — HTTP/3
      url: https://www.rfc-editor.org/rfc/rfc9114.html
    - title: Linux routing lookup with ip route
      url: https://man7.org/linux/man-pages/man8/ip-route.8.html
    - title: curl command-line manual
      url: https://curl.se/docs/manpage.html
  known_limitations:
    - OSI is a teaching model; real protocols and implementations do not always map neatly to a single layer.
---

## Learning objectives

- Separate what DNS, IP routing, TCP/UDP and an application protocol do.
- Relate the OSI model to the Internet's TCP/IP protocol suite without treating either as a packet trace.
- Use a layer-by-layer checklist when a connection fails.

## A request is a chain

Suppose a browser opens `https://example.com/` over HTTP/1.1 or HTTP/2. The browser resolves the hostname to an address, usually through DNS. IP routing directs packets toward that address, and TCP establishes a byte stream to a destination port, typically 443 for HTTPS. TLS protects the connection and lets the browser verify the server identity. HTTP defines the requests and responses sent inside that connection. HTTP/3 uses QUIC over UDP for its transport.

The destination **IP address** is what the network routes toward. The destination **port**, together with the address and transport protocol, identifies where the traffic should go. TCP and UDP have separate port spaces. DNS can return addresses for a name even when the route or service is unavailable.

OSI names seven teaching layers: physical, data link, network, transport, session, presentation and application. The TCP/IP view commonly groups link, internet, transport and application responsibilities. The models help organize questions; they are not mandatory debugging commands.

## TCP, UDP and ports

TCP provides an ordered byte stream with connection management and retransmission. UDP sends independent datagrams without TCP's delivery or ordering guarantees. Applications decide whether their needs fit one or the other; newer protocols such as QUIC use UDP as a substrate while implementing additional behavior above it.

A listening port is not a firewall rule. The process must bind to an address and port, the route must lead to the host, and intervening policy must permit traffic. A connection refusal often means the destination was reachable but no listener accepted it; a timeout can indicate filtering, routing or an unresponsive endpoint. Neither message proves one unique cause.

## Troubleshoot in order

Start with the name and the address the client actually tried. Check the route from the client's network namespace and the listener from the server's network namespace. Then check whether transport connects, whether TLS validates for HTTPS, and whether the application returns the expected status.

Try the checklist on Linux with a temporary HTTP server. In one terminal, create an empty directory and serve only that directory on IPv4 loopback. If port `8765` is in use, choose another unused port and use it throughout the exercise.

```sh
fixture=$(mktemp -d)
python3 -m http.server 8765 --bind 127.0.0.1 --directory "$fixture"
```

From a second terminal, in the same network namespace, run these checks:

```sh
getent ahostsv4 localhost
ip route get 127.0.0.1
ss -lnt 'sport = :8765'
curl --noproxy '*' -4 -I --connect-timeout 3 --max-time 5 http://localhost:8765/
```

`getent` uses the host's configured name service, which usually resolves `localhost` without DNS. `ip route get` shows the route the kernel selects for the address, and `ss` shows the listening TCP socket. `curl -I` sends an HTTP HEAD request. Expect a `200` response for `/`. Request `/missing` to see a `404` with the same listener and route. Both responses show that the service answered over HTTP.

Stop the server with Ctrl+C in the first terminal and remove its empty directory with `rmdir -- "$fixture"`. Repeat the socket check and the request. The listener should be gone and the connection should now be refused. This exercise covers local TCP and plain HTTP. For an HTTPS service, keep certificate verification enabled and use the intended hostname.

## Exercise and security

Draw the request chain and label name, address, route, transport, port, TLS and HTTP. For each failure symptom—name not found, connection refused, timeout, certificate error—name the first evidence you would gather. Avoid scans against systems you do not own.

Next: [read IP addresses and subnets](/foundations/ip-addresses-and-subnets/).
