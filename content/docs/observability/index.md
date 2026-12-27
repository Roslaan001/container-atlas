---
title: Observability
description: Seeing what container workloads on AWS are doing, and noticing when users are affected. Logs, metrics, alarms and platform events.
sidebar:
  order: 0
  label: Overview
atlas:
  type: meta
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
---

Compare platform health with a signal that measures what users experience. Start with the load balancer alarm investigation, then use the reliability and tracing lessons to connect user-facing symptoms with service evidence.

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
| Practising SLO investigation | [Measure release impact against an SLO](/practices/reliability-budget-burn/) (temporary AWS ECS/Fargate run and self-assessment) |
| Practising trace propagation | [Trace a request across local containers](/practices/trace-propagation/) (OpenTelemetry instrumentation and local Jaeger; self-assessed) |
| Reading why a task stopped | [Migration day: three services won't start](/incidents/image-pull-failures/) |

The [roadmap](/roadmap/#observability) lists every observability competency and which ones have content.
