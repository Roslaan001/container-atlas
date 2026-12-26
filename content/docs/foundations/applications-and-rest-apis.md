---
title: Understand applications and REST APIs
description: Learn the small application concepts that explain what a container starts, exposes and depends on.
sidebar:
  order: 16
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: beginner
  environment: conceptual
  competencies: [foundations.application.architecture]
  references:
    - title: MDN — An overview of HTTP
      url: https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Overview
    - title: RFC 9110 — HTTP Semantics
      url: https://www.rfc-editor.org/rfc/rfc9110
    - title: OpenAPI Specification
      url: https://spec.openapis.org/oas/latest.html
    - title: Roy Fielding — Representational State Transfer
      url: https://ics.uci.edu/~fielding/pubs/dissertation/rest_arch_style.htm
    - title: Kubernetes liveness, readiness and startup probes
      url: https://kubernetes.io/docs/concepts/workloads/pods/probes/
  known_limitations:
    - REST is an architectural style with varying usage in practice; an HTTP API is not automatically RESTful.
    - The probe behavior under Health and troubleshooting applies to Kubernetes; Docker health checks and Amazon ECS handle restarts and traffic routing differently.
---

## Learning objectives

- Describe a web application's process, port, configuration and dependencies.
- Read a basic HTTP request and response and explain common methods and status classes.
- Explain why health checks should test the capability they claim to represent.

## From code to a running service

A program becomes a process when the operating system starts it. A server process can bind to an interface and port, then handle requests. It may depend on a database, cache or another API. Container systems package the application and its runtime dependencies, but they do not automatically make the process listen on the right interface, provide configuration, or make dependencies reachable.

Most programs combine values (data), operations (functions), decisions (conditionals) and repetition (loops). A program reads inputs, transforms or stores data, and returns an output or error. You do not need a particular programming language to follow container engineering, but knowing what your application's entry point does, where it reads configuration and how it reports failure helps you choose the right container command and health check.

```text
client → resolve hostname → connect to IP and port → send HTTP request
       → application process → dependency, if needed
```

Inside a container, a service bound only to `127.0.0.1` may be unreachable from another container or host. Binding to `0.0.0.0` listens on all IPv4 interfaces in that network namespace; use the intended exposure and firewall policy rather than assuming it is safe to publish publicly.

## HTTP and APIs

An HTTP request includes a method and target, and it can carry headers and a body. `GET` requests a representation of a resource. `POST` asks the target resource to process the submitted content, which can create a resource. `PUT` asks the server to create or replace the state at the target URI. `DELETE` asks the server to remove the resource's association with that URI. The server decides what happens to any stored data.

For example, a client could ask a catalog service for item 42 with this HTTP/1.1 request:

```http
GET /items/42 HTTP/1.1
Host: catalog.example
```

If the item exists, the server might send this response:

```http
HTTP/1.1 200 OK
Content-Type: application/json
Content-Length: 9

{"id":42}
```

The first digit identifies the status class. `1xx` is informational, `2xx` indicates success, `3xx` indicates redirection, `4xx` reports a client error, and `5xx` reports a server error. For example, `404 Not Found` narrows the investigation to the requested resource or route. Use the request details and application logs to find the cause.

Representational State Transfer (REST) is an architectural style with constraints such as a uniform interface and stateless requests. With stateless requests, each request carries the information the server needs to understand it. OpenAPI describes an HTTP API's paths, operations, inputs and responses. Check that the document matches what the running service actually returns.

## Health and troubleshooting

In Kubernetes, repeated **liveness** probe failures can trigger a container restart. A failed **readiness** probe marks the Pod unready so Services stop routing regular traffic to it. If every replica checks the same failing dependency, all replicas can become unready. Base the check on what the application needs to serve requests. A TCP probe establishes that a connection can open. An HTTP probe can also check the response from a particular endpoint.

Exercise: sketch a small catalog service with one HTTP route, a port, a configuration value and a database dependency. For each component, identify one log or metric that would help diagnose an outage. Do not include real credentials in diagrams or sample configuration.

Next: [Docker fundamentals](/docker/).
