---
title: Understand applications and REST APIs
description: Learn the small application concepts that explain what a container starts, exposes and depends on.
sidebar:
  order: 16
atlas:
  type: lesson
  status: draft
  last_reviewed: 2026-12-07
  level: beginner
  environment: conceptual
  competencies: [foundations.application.architecture]
  references:
    - title: MDN — An overview of HTTP
      url: https://developer.mozilla.org/en-US/docs/Web/HTTP/Overview
    - title: RFC 9110 — HTTP Semantics
      url: https://www.rfc-editor.org/rfc/rfc9110
    - title: OpenAPI Specification
      url: https://spec.openapis.org/oas/latest.html
  known_limitations:
    - REST is an architectural style with varying usage in practice; an HTTP API is not automatically RESTful.
---

## Learning objectives

- Describe a web application's process, port, configuration and dependencies.
- Read a basic HTTP request and response and explain common methods and status classes.
- Explain why health checks should test the capability they claim to represent.

## From code to a running service

A program becomes a process when the operating system starts it. A server process can bind to an interface and port, then handle requests. It may depend on a database, cache or another API. Container systems package the application and its runtime dependencies, but they do not automatically make the process listen on the right interface, provide configuration, or make dependencies reachable.

Most programs combine values (data), operations (functions), decisions (conditionals) and repetition (loops). A program reads inputs, transforms or stores data, and returns an output or error. You do not need a particular programming language to follow container engineering, but knowing what your application's entry point does, where it reads configuration and how it reports failure helps you choose the right container command and health check.

```text
client → DNS name → IP:port → HTTP request → application process → dependency
```

Inside a container, a service bound only to `127.0.0.1` may be unreachable from another container or host. Binding to `0.0.0.0` listens on all IPv4 interfaces in that network namespace; use the intended exposure and firewall policy rather than assuming it is safe to publish publicly.

## HTTP and APIs

An HTTP request includes a method, target, headers and sometimes a body. GET commonly retrieves a representation; POST commonly submits or creates data; PUT and DELETE have defined semantics that applications should follow consistently. Responses include a status code: 2xx indicates success class, 4xx a client-error class and 5xx a server-error class. A status alone does not explain the root cause.

REST describes constraints for distributed systems; many products call any JSON-over-HTTP endpoint a REST API. OpenAPI can describe paths, operations, input and response schemas, but documentation can drift from implementation.

## Health and troubleshooting

A **liveness** check asks whether a process should continue running. A **readiness** check asks whether it can receive traffic now. A readiness check that depends on every downstream system can remove all replicas during a shared dependency outage, so choose the dependency scope deliberately. A TCP connection check only proves that a socket accepted a connection; an HTTP health endpoint can provide a stronger but still limited signal.

Exercise: sketch a small catalog service with one HTTP route, a port, a configuration value and a database dependency. For each component, identify one log or metric that would help diagnose an outage. Do not include real credentials in diagrams or sample configuration.

Next: [Docker fundamentals](/docker/).
