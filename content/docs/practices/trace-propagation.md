---
title: Trace a request across local containers
description: Instrument two containerized Node.js services with OpenTelemetry, follow W3C trace context across HTTP, and diagnose a delayed dependency in Jaeger.
sidebar:
  order: 24
atlas:
  type: practice
  status: locally-tested
  reviewed_by: [Roslaan001]
  verified_by: [Roslaan001]
  last_reviewed: 2026-12-27
  level: intermediate
  environment: local
  competencies:
    - observability.tracing.propagate-context
    - observability.events.correlate
    - observability.logs.find
  references:
    - title: OpenTelemetry JavaScript getting started
      url: https://opentelemetry.io/docs/languages/js/getting-started/nodejs/
    - title: OpenTelemetry context propagation
      url: https://opentelemetry.io/docs/concepts/context-propagation/
    - title: Jaeger getting started
      url: https://www.jaegertracing.io/docs/2.23/getting-started/
  tested_with:
    - Podman Engine 6.2.1 on Fedora Linux 45 x86_64, using Docker Compose 5.7.1 as Podman's external Compose provider
    - Node.js 22.24.0 Alpine fixture with OpenTelemetry JS SDK, HTTP instrumentation, and OTLP HTTP exporter 0.302.0; Jaeger 2.23.0; Node.js v24.21.0 verifier
  execution_evidence:
    - path: evidence/trace-propagation/2026-12-27.md
      date: 2026-12-27
  known_limitations:
    - This local demonstration sends spans directly to Jaeger over OTLP and does not include an OpenTelemetry Collector, production sampling policy, durable storage, authentication, or TLS.
    - The synthetic checkout and inventory services do not perform a real purchase or reservation. Their delay and timeout are deterministic teaching controls, not production recommendations.
    - Verified locally with Podman Engine 6.2.1, Docker Compose 5.7.1, and verify-traces.mjs on 2026-12-27 (evidence/trace-propagation/2026-12-27.md). Finch Compose and Docker Engine were not separately verified against compose.yaml, and Docker Engine does not forward published host ports on an internal-only bridge network.
    - The exercise is self-assessed. A locally visible trace does not prove that a production deployment exports every trace or is independently verified.
  assessment:
    mode: practical
    objective: Verify instrumentation, context propagation, trace/log correlation, and diagnosis across two containerized HTTP services.
    task: |
      Start the local checkout, inventory, and Jaeger containers. Send one normal request and one request that makes inventory slower than the checkout timeout. In Jaeger, inspect the resulting traces and show that each request's server, application, and HTTP client spans are causally related. Correlate a service log with the trace ID, identify the delayed boundary, and explain what this local trace cannot establish about production behavior.
    acceptance_criteria:
      - Record container engine and versions, Node image, OpenTelemetry packages, and Jaeger version.
      - Show one successful checkout trace with checkout and inventory service spans sharing one trace ID and correct parent-child relationships.
      - Show one slow checkout that returns 503, identify the 800 ms client timeout and 1200 ms inventory delay, and distinguish observed timing from root-cause certainty.
      - Match a structured log's trace ID to the corresponding Jaeger trace without collecting credentials, request bodies, or personal data.
      - Explain why direct local OTLP export, unsampled synthetic traces, and a single local runtime do not establish production sampling, durability, security, or service capacity.
      - Stop and remove only the named exercise containers and network; do not use AWS credentials or create cloud resources.
    evidence: command-output
    evaluation: self-assessed
---

## Goal

Follow a request from a checkout container into an inventory container. Confirm that the OpenTelemetry HTTP instrumentation connects the client and server spans with W3C trace context. Then cause a bounded delay and use the trace and structured logs to locate the timeout.

This exercise uses Finch Compose or Docker Compose, Node.js containers, and Jaeger. It creates **US$0 in AWS resources**. Container images and Node packages are downloaded, so it uses local disk, CPU, and network bandwidth. It runs no user-supplied code and has no privileged containers, host mounts, or externally published application ports.

## Prerequisites

- Finch with Compose support, or Docker Engine with the Compose plugin.
- `curl` and a browser.
- Available local ports 18080 and 16686.
- Enough disk space to download the Node.js and Jaeger images and the pinned npm dependencies.

## Start the services

From the repository root, build and start the lab:

~~~console
$ cd labs/trace-propagation/
$ finch compose -p atlas-trace-practice -f compose.yaml up --build -d
~~~

The validated path used Podman with Compose (`podman compose`). `compose.yaml` attaches the services only to an `internal: true` network while publishing loopback ports (`127.0.0.1:18080` and `127.0.0.1:16686`). On Docker Engine, published host ports on an `internal: true`-only bridge network are not forwarded from the host, and Finch Compose has not yet been separately verified with this file; if your runtime blocks loopback access to `internal: true` published ports, record that runtime difference rather than exposing ports on `0.0.0.0`. Wait for the services to start, then confirm checkout is listening:

~~~console
$ curl --fail http://127.0.0.1:18080/health
ok
~~~

Open [Jaeger](http://127.0.0.1:16686). Select the `checkout` service and allow a few seconds for spans to export.

## Follow a successful request

Send a normal request and record the response's `x-atlas-trace-id` header:

~~~console
$ curl -i http://127.0.0.1:18080/checkout
~~~

In Jaeger, search for service `checkout`. Open the trace that matches the response trace ID. Follow its server span, `checkout.process` and `checkout.reserve_inventory` work, HTTP client span, inventory server span, and `inventory.reserve`. Check that child spans share the trace ID and have the parent relationship expected from the call path.

Read the service logs (`finch compose -p atlas-trace-practice -f compose.yaml logs checkout inventory`, or `podman compose`) and match the `trace_id` in the structured JSON to the same trace. Record which service emitted each log and which active span was current.

## Investigate a delayed dependency

The `/checkout/slow` route makes inventory wait 1,200 ms. Checkout's outbound request has an 800 ms timeout, so the request should return HTTP 503 while inventory is still working:

~~~console
$ curl -i http://127.0.0.1:18080/checkout/slow
~~~

Find the new trace. Compare the checkout HTTP client span, the checkout application span, and the inventory server span. The client times out before the inventory delay completes. Explain what the trace shows, why the caller can fail before the callee finishes, and what additional dependency-side evidence would be useful in a real incident.

Inspect service logs and correlate the failure by trace ID. Do not treat matching timestamps alone as proof that spans are connected; confirm the trace ID and parent IDs in Jaeger.

## Analysis

Write a short note containing:

1. The successful request's trace ID and the service-to-service parent-child path.
2. The delayed request's status, observed client timeout, inventory duration, and trace ID.
3. One log line from each service that shares the trace ID, with no sensitive data.
4. A diagnosis that separates observed facts from a root-cause hypothesis.
5. One production limitation involving sampling, exporter failure, data access, retention, or span cardinality.

Do not copy the example trace IDs from another run. Do not add request payloads, credentials, tokens, or customer data as span attributes. The deterministic controls use fixed route names so their values do not appear as arbitrary URL query attributes; the test verifier also rejects traces containing a URL query attribute.

## Clean up

Stop only the named Compose project and remove its containers and network:

~~~console
$ finch compose -p atlas-trace-practice -f compose.yaml down --remove-orphans
$ finch ps --all
~~~

For Docker, replace `finch compose` with `docker compose`. The reusable local image may remain cached; remove only `atlas-otel-trace-lab:local` if you want to reclaim its disk space and have confirmed no other local work uses it. No AWS cleanup is required.
