---
title: Distributed tracing and context propagation
description: Instrument containerized services with OpenTelemetry, propagate trace context across service calls, and interpret spans without overstating what a trace proves.
sidebar:
  order: 3
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: intermediate
  environment: conceptual
  competencies:
    - observability.tracing.propagate-context
    - observability.events.correlate
  references:
    - title: OpenTelemetry JavaScript getting started
      url: https://opentelemetry.io/docs/languages/js/getting-started/nodejs/
    - title: OpenTelemetry context propagation
      url: https://opentelemetry.io/docs/concepts/context-propagation/
    - title: OpenTelemetry JavaScript signal status
      url: https://opentelemetry.io/docs/languages/js/#status-and-releases
    - title: OpenTelemetry JavaScript propagation
      url: https://opentelemetry.io/docs/languages/js/propagation/
    - title: Jaeger getting started
      url: https://www.jaegertracing.io/docs/2.23/getting-started/
  known_limitations:
    - This page is a conceptual review-only lesson; hands-on local execution steps live in the linked trace propagation practice.
    - The local practice uses a small Node.js example and Jaeger; it does not establish production sampling, retention, access-control, or high-availability settings.
    - OpenTelemetry JavaScript traces are stable, while its logs signal remains in development; the practice correlates ordinary structured application logs with trace IDs instead of using the OpenTelemetry Logs SDK.
---

Metrics summarize behavior over a population, logs describe discrete events, and traces connect work for one request across process and network boundaries. When services propagate context, a trace can show how work in one service led to work in another. A partial trace can still describe the instrumented portion of a request.

## Instrument service boundaries

An OpenTelemetry SDK creates spans and exports them in a standard format. Instrumentation libraries can create spans for supported libraries such as Node.js HTTP servers and clients. Application code can add spans around meaningful work, such as an order lookup, without turning every function call into a span.

Initialize instrumentation before loading the application modules it must patch. Set a stable service name for each independently operated process. Configure the exporter endpoint explicitly; do not bake credentials or production collector addresses into an image.

For a local, two-service walkthrough, use the [trace propagation practice](/practices/trace-propagation/). It starts two instrumented container services and a local Jaeger backend, then follows one successful request and one delayed dependency request.

## Propagate context

For HTTP, the W3C Trace Context format commonly carries the current trace and parent span in the `traceparent` header. OpenTelemetry instrumentation usually injects that context into supported outbound clients and extracts it on the receiving server. A downstream server span continues the propagated trace ID and uses the span ID carried in the header as its parent. When outbound HTTP client instrumentation creates a client span, the receiving server span is a child of that client span.

When a library is not instrumented, context may need to be injected and extracted explicitly. Verify the trace ID and the parent-child relationship in the tracing backend. Similar timestamps alone give weaker evidence.

## Read traces as evidence

Start with a request whose user-visible outcome is known. Follow the trace ID through its spans, compare start times and durations, and inspect status and selected attributes. A long span identifies where time was observed; it does not, by itself, prove why that work was slow. Correlate it with logs, dependency metrics, a deployment timeline, or a controlled comparison before concluding root cause.

Structured logs can include the active trace ID and span ID so an operator can move from an event to the relevant trace. Include only bounded, useful fields. Do not attach credentials, authorization headers, request bodies, customer identifiers, or unbounded values such as raw URLs containing arbitrary parameters.

## Operational limits

- Sampling reduces telemetry volume, but head sampling can omit a trace before a later error is known. Choose a policy based on the questions operators must answer.
- High-cardinality attributes can increase storage and query costs. Prefer bounded route templates and stable operation names over raw paths or request IDs in span names, span attributes, and metric labels.
- Exporters can fail or queue data. Application availability should not depend on a tracing backend being reachable; bound buffers and observe dropped spans.
- Trace data may contain sensitive operational context. Apply access controls, retention limits, and redaction before sending it to a shared backend.
- Instrumentation adds overhead and may behave differently across libraries and runtime versions. Validate the actual deployed combination.

The local exercise is self-assessed. A trace that appears in Jaeger demonstrates the configured sample path only; it does not establish production durability, complete sampling, or independently verified competency.
