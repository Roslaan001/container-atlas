---
title: Investigate a reliability budget burn
description: Correlate simulated request metrics, traces, logs and a release event, calculate SLO budget impact, and write a recovery and post-incident plan.
sidebar:
  order: 23
atlas:
  type: practice
  services: [Containers, Kubernetes, Amazon ECS]
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: intermediate
  environment: simulated
  competencies:
    - observability.slo.error-budgets
    - observability.alarms.user-impact
    - observability.events.correlate
    - foundations.health.checks
    - foundations.distributed.resilience
  references:
    - title: Google SRE Workbook, Service Level Objectives
      url: https://sre.google/workbook/implementing-slos/
    - title: Google SRE Workbook, Error Budget Policy
      url: https://sre.google/workbook/error-budget-policy/
    - title: Google SRE Workbook, Alerting on SLOs
      url: https://sre.google/workbook/alerting-on-slos/
    - title: OpenTelemetry, Traces
      url: https://opentelemetry.io/docs/concepts/signals/traces/
    - title: OpenTelemetry, Context Propagation
      url: https://opentelemetry.io/docs/concepts/context-propagation/
    - title: AWS Builders' Library, Timeouts, retries, and backoff with jitter
      url: https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/
    - title: AWS Builders' Library, Making retries safe with idempotent APIs
      url: https://aws.amazon.com/builders-library/making-retries-safe-with-idempotent-APIs/
  known_limitations:
    - All service names, timeseries, logs, traces and release events below are constructed for this deterministic exercise; they are not captured from AWS or a production service.
    - The exercise does not execute a release, connect to an observability backend, or automatically grade a learner's diagnosis.
    - A correlation between the release and the incident is evidence for a hypothesis, not proof of causation. State what additional check you would perform.
    - The scenario does not provide the inventory reservation API's idempotency contract or dependency-side telemetry. Retry safety and dependency load must be treated as unresolved evidence, not assumed facts.
  assessment:
    mode: scenario
    objective: Investigate user impact, quantify the reliability budget consumed, assess whether the retry policy fits the request deadline and operation semantics, and recommend a bounded response supported by more than one telemetry source.
    task: |
      A containerized checkout API is returning intermittent errors. The platform dashboard still shows all replicas Ready. Use the supplied simulated request counts, metrics, trace, logs and release timeline to identify user impact, calculate the SLO budget remaining, and evaluate the retry change against the 2-second end-to-end deadline. The evidence does not state whether inventory reservations are idempotent. Recommend a safe retry and overload-control policy, identify the missing evidence you need, and prepare a recovery and post-incident plan. Do not treat Ready replicas or a coincident deployment as conclusive evidence.
    acceptance_criteria:
      - "State the request-based SLI and target: at least 99.9% of eligible requests succeed in the rolling 30-day window."
      - Calculate a 20,000-request error budget from 20,000,000 eligible requests and the 99.9% target; calculate 77% consumed and 4,600 bad requests remaining from the supplied 15,400 bad-request count.
      - Use the 15-minute error and latency data to describe user impact, and explain why Ready replicas do not contradict that impact.
      - Correlate the release time, trace spans, dependency timeout and retry logs; distinguish this supported hypothesis from proof and name one discriminating follow-up check.
      - Recommend a bounded, reversible recovery, identify how to verify user recovery with the same SLI, and record a blameless post-incident follow-up.
      - Compare the observed three 750 ms attempts with the 2-second request deadline; propose a timeout allocation that reserves time for other work and response handling, without presenting a universal production value.
      - State that retry safety for `inventory.reserve` is unknown from this packet; identify the idempotency contract or stable idempotency-key behavior needed before retrying a side-effecting operation.
      - Propose eligible retry errors, a maximum attempt bound, and exponential backoff with jitter; do not retry when the remaining deadline cannot support a useful attempt.
      - Choose one overload control beyond retries (for example a concurrency limit, bounded queue, or load shedding) and name a signal that would show whether it is protecting the dependency.
      - Keep the response self-assessed; do not claim that the simulated evidence proves an AWS deployment or independently verifies a competency.
    evidence: explanation
    evaluation: self-assessed
---

## Scenario

At 10:15 UTC, the checkout team reports a rise in failed requests. The platform dashboard shows the service replicas are healthy. A release changed how the API retries calls to its inventory dependency at 10:02 UTC. You are the on-call engineer. Decide whether users are affected, what the available evidence supports, how much of the reliability budget remains, and what you would do next.

**This is a deterministic simulated exercise.** The evidence below is invented for practice and is not a transcript from an AWS account, customer system or production incident. The figures are intentionally internally consistent; preserve them as scenario inputs rather than presenting them as measured Container Atlas results.

## Service objective

The team defines a request-based availability SLO:

> At least **99.9% of eligible checkout API requests succeed** over a rolling 30-day window.

For this exercise, an eligible request is a customer `POST /checkout` received by the API. A good request returns a successful response within the team's stated 2-second request deadline. A failed response or a response exceeding the deadline counts as bad. Readiness and liveness probes are excluded from both numerator and denominator.

At the current snapshot, the 30-day SLI query reports **20,000,000 eligible requests** and **15,400 bad requests**. The team has not documented a formal error-budget policy; recommend one rather than assuming what budget consumption authorizes.

## Evidence packet

### User-facing metrics

```text
Window: 10:00–10:15 UTC (simulated)
Eligible POST /checkout requests: 18,000
Good responses within 2 seconds: 14,400
Bad responses: 3,600 (20.0%)
HTTP 5xx responses: 3,060
Timed out before a response: 540
p50 latency: 184 ms
p95 latency: 2,410 ms
p99 latency: 4,980 ms
Replica readiness: 6/6 Ready throughout the window
```

### Distributed trace — one failed request

```text
trace_id=sim-7f31   POST /checkout   total=2,269 ms   status=ERROR
  span api.validate_cart             18 ms   status=OK
  span inventory.reserve           2,251 ms   status=ERROR
    attempt=1                         751 ms   deadline exceeded
    attempt=2                         750 ms   deadline exceeded
    attempt=3                         750 ms   deadline exceeded
  span checkout.write_order             0 ms   status=NOT_REACHED
```

### Correlated application log entries

```text
10:12:42.018Z INFO inventory request started trace_id=sim-7f31 attempt=1 timeout_ms=750
10:12:42.769Z WARN inventory request timed out; retrying trace_id=sim-7f31 attempt=2 max_attempts=3
10:12:43.519Z WARN inventory request timed out; retrying trace_id=sim-7f31 attempt=3 max_attempts=3
10:12:44.269Z ERROR inventory reservation failed trace_id=sim-7f31 attempts=3
```

### Change and platform timeline

```text
10:02:11Z deployment checkout-api revision 42 completed; all 6 replicas Ready
10:03:00Z simulated inventory dependency p95 latency increased from 90 ms to 620 ms
10:05:00Z checkout 5xx rate crossed the team's 1% dashboard threshold
10:08:00Z synthetic readiness probe continued returning HTTP 200
10:15:00Z incident evidence snapshot taken
```

The deployment changed `inventory.maxAttempts` from 1 to 3 and retained a 750 ms per-attempt timeout. The evidence packet does not show dependency-side logs, the prior revision's behavior under the same dependency latency, whether `inventory.reserve` is idempotent, or whether any other change occurred. No idempotency key appears in the supplied request logs.

## Investigate before opening the analysis

1. Calculate the full-window error budget, the consumed fraction and the number of bad requests remaining.
2. Explain what the 15-minute metrics say about user impact and why a Ready signal does not contradict them.
3. Follow the trace and log correlation. Which operation consumed the time, and what happened to the order-write span?
4. Compare the deployment and dependency timeline. What is your leading hypothesis, and what evidence could disprove it?
5. Propose a safe recovery that limits ongoing impact. State how you would verify recovery and what you would write in a post-incident review.
6. Do the three observed attempts fit within the 2-second request deadline? Propose a timeout budget that includes local work, dependency calls, backoff and response handling.
7. Is retrying `inventory.reserve` safe when its outcome is unknown? What API contract or idempotency evidence would change your decision?
8. Which errors would you retry, how many total attempts would you allow, and how would backoff with jitter stay inside the remaining deadline?
9. What overload control would protect inventory if it remains slow, and which metric would show that the control is working?

<details>
<summary>Analysis and self-review</summary>

For the rolling 30-day window, a 99.9% target allows a bad-request fraction of 0.1%:

~~~text
20,000,000 eligible requests × 0.001 = 20,000 allowed bad requests
15,400 bad requests ÷ 20,000 = 77% of the error budget consumed
20,000 − 15,400 = 4,600 bad requests remaining
~~~

During the 15-minute evidence window, 3,600 of 18,000 eligible requests were bad, a 20% bad-request rate. That is severe user impact even while all replicas remained Ready: the probe checks that a process can answer its readiness endpoint, not that a checkout request can complete through its inventory dependency. The full-window SLO has not yet exhausted its budget, but a high short-window error rate calls for immediate investigation and mitigation; remaining budget is not a reason to leave a known outage running.

The trace shows the request spent about 2.25 seconds across three inventory attempts and never reached `checkout.write_order`, exceeding the stated 2-second deadline. Correlated logs show 750 ms timeouts and retries. The rollout increased attempts shortly before the incident, while dependency latency also rose. This supports a hypothesis that retries amplified latency or load, but it does not establish causation: dependency degradation could be the primary cause, the retry change could be a response to an earlier symptom, or both changes could contribute.

A safe next step is to compare dependency-side request rates and outcomes, inspect the previous revision's retry behavior against the same dependency window if available, and use a controlled rollback or feature-flag change if the retry setting is reversible. Avoid increasing retry counts or timeouts without checking queueing and dependency capacity. After the change, verify the same request-based SLI and latency distribution, correlate new traces and logs, and confirm the error rate is falling. The post-incident note should describe user impact, timeline, contributing factors and owned follow-up actions without blaming an individual.

The retry design also needs a separate safety review. Three 750 ms attempts consume 2.25 seconds before request setup, other work, or a response can finish, so the observed policy cannot meet the 2-second end-to-end deadline. The packet does not establish whether `inventory.reserve` can safely repeat after an ambiguous timeout. Treat it as unsafe to retry until its contract is known; a stable idempotency key with defined scope and retention can make a retry safe when the service enforces that contract. For any permitted retries, specify the retryable error set, cap total attempts, use exponential backoff with jitter, and stop when the remaining deadline is insufficient. A concurrency limit or bounded queue can limit additional pressure; monitor in-flight requests, queue depth/age, rejection rate, dependency latency, and retry attempts to see its effect. These are design conclusions for the scenario, not production settings to copy without workload evidence.

There is no single universal policy for the remaining 4,600 errors. The service team should document which burn-rate signals page, who can pause releases, what mitigations are approved, and how the budget is reset at the end of the rolling window.

</details>

## Deliverable

Write a short incident note with the calculations, evidence supporting and challenging your hypothesis, a reversible mitigation, the recovery signal, and one preventive action. Record uncertainty explicitly. This page is a self-assessed exercise: completing it or matching the supplied analysis does not run a service, prove an AWS configuration, or independently demonstrate a competency.
