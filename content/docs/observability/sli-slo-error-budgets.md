---
title: Service indicators, objectives and error budgets
description: Define a user-centered reliability target, calculate its error budget, and use telemetry to make operational decisions.
sidebar:
  order: 2
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: intermediate
  environment: conceptual
  competencies:
    - observability.slo.error-budgets
    - observability.alarms.user-impact
    - observability.events.correlate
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
  known_limitations:
    - This is a platform-neutral conceptual lesson. It does not configure a monitoring backend or establish an organization's reliability policy.
---

Container health is useful operational evidence, but a running task or Ready pod does not prove that requests are succeeding. Reliability targets should describe an outcome users experience, and the signals used to measure that outcome should be explicit.

## SLI, SLO and SLA

- A **service level indicator (SLI)** is a defined measurement of a service outcome. For a request-based availability SLI, define the eligible requests and which responses count as good.
- A **service level objective (SLO)** is the target for that indicator over a stated time window. For example: at least 99.9% of eligible checkout requests succeed over a rolling 30-day window.
- A **service level agreement (SLA)** is an external commitment, often with consequences when a target is missed. An internal SLO can be stricter and should guide operations before an SLA is breached.

Define exclusions carefully. If health probes, retries, cancelled requests or internal traffic are excluded, record exactly how they are identified. A denominator that changes with the incident can make a dashboard look healthy while users are failing.

## Calculate the error budget

For a request-based availability SLO:

~~~text
allowed bad requests = eligible requests in the window × (1 − SLO target)
budget consumed       = bad requests ÷ allowed bad requests
budget remaining      = allowed bad requests − bad requests
~~~

At a 99.9% target, the allowed error fraction is 0.1%. If 20,000,000 requests are eligible in the rolling window, the budget is 20,000 bad requests. If 15,400 count as bad, 77% of that budget is consumed and 4,600 remain. The percentage target alone does not reveal the actual number of failures; request volume matters.

Keep the eligibility rules and measurement window consistent. If there are no eligible requests, allowed bad requests is zero, so both the observed error rate and error budget consumed are undefined (there is no observed error fraction to divide by the allowed error fraction `1 − SLO target`). A negative remaining count means the service exceeded the budget. Agree in advance how to respond to rapid burn, sustained degradation and an exhausted budget.

## Use signals together

Metrics show trends and user impact. Logs describe events in a process. Traces connect work across service boundaries when trace context is propagated. Deployment, scaling and platform events provide a timeline. These signals answer different questions:

1. **Did users experience a failure?** Check the SLI and user-facing error or latency metrics.
2. **Where did the request spend time or fail?** Follow a representative trace and correlate its trace ID with service logs.
3. **What changed around the same time?** Compare the trace and metric window with release and platform events.
4. **Did the response restore the user outcome?** Check the same SLI after remediation and allow for the measurement and alerting delay.

Temporal correlation helps form a hypothesis; it does not prove that a release caused the failure. Compare affected and unaffected requests, inspect the relevant span attributes and logs, and look for a controlled recovery signal. Do not page on every internal health signal if it does not predict user impact.

## Burn-rate alerts and response

Burn rate is the observed bad-request fraction divided by the fraction allowed by the SLO. For a 99.9% SLO, a measured bad-request fraction of 1% is a 10× burn rate. That compares error fractions. The count of requests and how traffic varies over time affect how quickly the budget is spent. Use shorter windows to detect sharp changes and longer ones to confirm sustained impact. Choose thresholds and notification actions based on the service's own risk and response needs. A burn-rate alert should identify the SLO and user-facing symptom it protects.

When the service is burning budget:

- mitigate ongoing user harm first, using a safe rollback, traffic shift or feature disablement when appropriate;
- preserve the evidence needed to understand the incident;
- verify recovery against the same user-facing indicator that detected the issue;
- record the cause, uncertainty, impact, and follow-up actions in a blameless review;
- use the team's written policy to guide release decisions after the incident.

Practise this sequence in [Measure release impact against an SLO](/practices/reliability-budget-burn/). It runs a temporary ECS Fargate release exercise in AWS with a self-assessment rubric; it does not establish a production 30-day SLI or score a learner automatically.
