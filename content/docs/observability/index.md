---
title: Observability
description: Seeing what container workloads on AWS are doing, and noticing when users are affected. Logs, metrics, alarms and platform events.
sidebar:
  order: 0
  label: Overview
atlas:
  type: meta
  status: draft
  last_reviewed: 2026-11-20
---

The incidents on this site keep showing the same gap: the platform's own health view looked fine, or looked alarming, while users had a different experience. Beanstalk reported success during an outage; health turned Red for health-check traffic users never sent; Auto Mode moved a pod and nobody saw it but a synthetic check. This section is about closing that gap.

## Pages

| Page | What you'll learn |
|---|---|
| [Alarms that match what users feel](/observability/alarms-and-metrics/) | Three load balancer alarms measured against a safe failed release and a real outage, how late the right one fired, and what Container Insights adds |
| [Service indicators, objectives and error budgets](/observability/sli-slo-error-budgets/) | Define a user-centered reliability target, calculate the allowed failure budget, and connect it to traces and operational response |
| [Distributed tracing and context propagation](/observability/distributed-tracing/) | Instrument service boundaries, propagate W3C trace context, correlate logs, and interpret span relationships |

## Elsewhere on the site

| Topic | Where it's taught |
|---|---|
| Finding a container's logs | [Beanstalk Cluster lab](/elastic-beanstalk/cluster-first-environment/) (shared log groups, one stream per pod), [AWS Batch lab](/batch/first-job/) (job logs) |
| Correlating errors with platform events | [The release that never went live](/incidents/beanstalk-release-never-live/) |
| Practising SLO investigation | [Investigate a reliability budget burn](/practices/reliability-budget-burn/) (simulated evidence and self-review) |
| Practising trace propagation | [Trace a request across local containers](/practices/trace-propagation/) (OpenTelemetry instrumentation and local Jaeger; self-assessed) |
| Reading why a task stopped | [Migration day: three services won't start](/incidents/image-pull-failures/) |

The [roadmap](/roadmap/#observability) lists every observability competency and which ones have content.
