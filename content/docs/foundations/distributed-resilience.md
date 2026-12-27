---
title: Bound retries and failures across services
description: Design timeouts, retry policies and overload controls around an end-to-end request deadline so one failing dependency does not overwhelm the rest of a container platform.
sidebar:
  order: 24
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: intermediate
  environment: conceptual
  competencies: [foundations.distributed.resilience]
  references:
    - title: AWS Builders' Library — Timeouts, retries, and backoff with jitter
      url: https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/
    - title: AWS Builders' Library — Making retries safe with idempotent APIs
      url: https://aws.amazon.com/builders-library/making-retries-safe-with-idempotent-APIs/
    - title: gRPC deadlines and deadline propagation
      url: https://grpc.io/docs/guides/deadlines/
    - title: Amazon ECS deployment circuit breaker
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/deployment-circuit-breaker.html
    - title: Google SRE Book — Addressing Cascading Failures
      url: https://sre.google/sre-book/addressing-cascading-failures/
    - title: Google SRE Book — Handling Overload
      url: https://sre.google/sre-book/handling-overload/
  known_limitations:
    - This is a conceptual design lesson with a constructed example; it does not measure a live service or prescribe universal timeout values.
    - Circuit breakers, queues, concurrency limits and client retry behavior vary by library and platform. Verify the behavior of the implementation you operate.
---

## Prerequisites

Before starting this lesson, review [Applications and REST APIs](/foundations/applications-and-rest-apis/) and [Networking and connection errors](/foundations/networking-basics/).

## Learning objectives

- Fit dependency timeouts inside the caller's end-to-end deadline.
- Decide whether an operation can be retried safely and whether the failure is transient.
- Bound retries and avoid synchronized retry bursts.
- Protect a struggling dependency with limits, load shedding or bounded queues.
- Explain why retries alone do not provide resilience.

## Start with the caller's deadline

A timeout limits how long one operation waits. A deadline limits the total time available for the whole request. If a client gives a service 2 seconds to respond, every step—validation, dependency calls, retries, and response serialization—must fit within that budget. Cap each downstream call at the time remaining after reserving time for any later steps and the response.

For example, if an API has a 2-second request deadline and reserves 200 ms for local work and response handling, its dependency calls together have at most 1.8 seconds. Three sequential attempts each allowed 750 ms can consume 2.25 seconds before any backoff or local work. The caller may already have abandoned the request while the service continues to consume threads, sockets and dependency capacity. These are constructed figures to reason about; a real timeout should be selected from the service's latency distribution, acceptable false-timeout rate and user-facing deadline.

Check what each client timeout covers, including DNS lookup, connection establishment and the TLS handshake. Propagate the remaining deadline across service boundaries when the protocol and framework support it. When the deadline expires, have each service stop work it can safely cancel. Side effects already accepted by a dependency can survive cancellation.

## Retry only when the operation and failure allow it

A timeout tells the caller it did not receive a result in time. It does not prove that the dependency did no work. A payment or order creation may have completed even if its response was lost. Retrying such a request can create a duplicate unless the operation is naturally idempotent or the server deduplicates requests. With idempotency keys, reuse the same key for retries of one logical operation and check how the server scopes the key and how long it retains it.

Before retrying, answer three questions:

1. **Is this failure plausibly transient?** A connection reset or throttling response may recover. Invalid input, access denied, and a deterministic application error usually will not.
2. **Is repeating the operation safe?** Use idempotent semantics or an idempotency mechanism for side effects. Do not infer safety from a client-side timeout.
3. **Is there enough deadline and capacity left?** Do not start another attempt if it cannot finish usefully within the remaining deadline or is likely to worsen overload.

Keep retries bounded. Choose a maximum total attempt count, including the first try, and a retryable error set. Use capped exponential backoff with jitter to spread retries after a shared failure. Choose where retries happen along the call chain. If each of three layers can make three attempts per incoming call, one user request can cause up to 27 attempts against the deepest dependency. Consider a shared retry budget, such as a cap on retries per minute, to limit extra traffic across requests.

## Protect dependencies when they are unhealthy

Retries can help with a brief, isolated failure. During overload, each retry adds work to the component already struggling. Pair a bounded retry policy with controls appropriate to the workload:

- **Concurrency limits or bulkheads** cap in-flight work and keep one dependency from consuming every worker, connection or file descriptor.
- **Bounded queues** absorb a limited burst when work can wait. Cap queue depth and how long work can wait, and monitor both. An unbounded queue turns overload into growing latency and can exhaust memory.
- **Load shedding** rejects lower-priority or expired work early when accepting it would delay more valuable work.
- **Circuit breakers** can temporarily stop calls after a failure threshold and later allow limited probes. Keep deadline and idempotency rules in force when a breaker allows those probes. Unlike a client-side dependency breaker, the Amazon ECS deployment circuit breaker applies to rolling deployments and can trigger a rollback when a deployment fails.

Watch user-facing success and latency alongside dependency latency, in-flight calls, queue depth or age, rejection counts, and retry attempts. A breaker opening is not by itself proof that users recovered; validate the service-level signal and confirm that recovery traffic does not immediately overload the dependency again.

## Work through a design

An API has a 2-second request deadline. It calls a read-only inventory lookup and then writes an order. The inventory dependency is intermittently slow, and callers may retry the API after a timeout.

Write down:

1. How much time belongs to local work, inventory, the order write and response handling? Which deadline is propagated to each call?
2. Which inventory errors, if any, are worth retrying? How many attempts fit the remaining budget, including backoff?
3. Is the order write safe to repeat if the response is lost? What server-side mechanism would make a repeat safe?
4. What would cap concurrent inventory calls during degradation? What user-visible behavior occurs when that cap is reached?
5. Which metrics and traces would distinguish useful recovery from retry amplification?

There is no single correct timeout split without latency and product requirements. A strong design states its assumptions, keeps total work inside the caller's deadline, bounds repeated work, and explains what happens when the dependency remains unavailable. You can also follow the [Measure release impact against an SLO practice](/practices/reliability-budget-burn/), which measures protected versus unprotected ECS Fargate releases in AWS against a request-based SLI (note that it exercises deployment protection and rollback rather than dependency retry policies or idempotency). That practice is self-assessed and does not independently verify this competency.

## Further reading

- AWS Builders' Library, [Timeouts, retries, and backoff with jitter](https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/)
- AWS Builders' Library, [Making retries safe with idempotent APIs](https://aws.amazon.com/builders-library/making-retries-safe-with-idempotent-APIs/)
- gRPC, [Deadlines](https://grpc.io/docs/guides/deadlines/)
- Amazon ECS, [Deployment circuit breaker](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/deployment-circuit-breaker.html)
- Google SRE Book, [Addressing Cascading Failures](https://sre.google/sre-book/addressing-cascading-failures/)
- Google SRE Book, [Handling Overload](https://sre.google/sre-book/handling-overload/)
