# Observability Evidence Audit

**Audit date:** 2026-12-16  
**Base:** `main` at `3f9a9ab`  
**Scope:** Existing observability competencies, linked lessons and practices, AWS evidence, incident content, and practical coverage for metrics, logs, traces, SLOs and event correlation.

## Summary

The existing curriculum has strong, distinct evidence for user-impact alarms and container metrics, finding logs during real container workloads, correlating incidents with platform events, and reasoning about SLOs. The specific gap is hands-on distributed tracing: learners could interpret a constructed trace in the reliability-budget exercise, but had no practice instrumenting service boundaries, propagating trace context across containers, or verifying parent-child span relationships in a backend.

This change adds one competency for that distinct observable skill, a lesson and a local two-service practice using OpenTelemetry JavaScript and Jaeger. It does not duplicate the existing metric, log, SLO or incident competencies. The local practice is self-assessed and does not claim production readiness or independent verification.

## Existing coverage inventory

| Competency | Existing evidence | Audit finding |
|---|---|---|
| `observability.logs.find` | Batch first-job and troubleshooting content, ECS troubleshooting, Beanstalk Cluster lab, ECS first-service lab and the cross-service capstone | Learners inspect logs for running and stopped work in several real service workflows. The practice includes a new trace-correlated structured log example without replacing these AWS-specific paths. |
| `observability.metrics.container` | AWS-verified ECS alarms and Container Insights lesson; ECS first-service capstone | Actual Container Insights metrics were recorded for an ECS/Fargate service. Strong service-specific metric evidence exists. |
| `observability.alarms.user-impact` | AWS-verified ALB alarm lesson and simulated reliability-budget practice | Real user requests were compared with ALB alarm behavior, including false positives and detection delay. |
| `observability.events.correlate` | AWS-verified alarm lesson, Beanstalk release incident, EKS consolidation incident, and simulated reliability-budget practice | Real deployment and platform timelines are available, and the practice explicitly distinguishes correlation from causation. |
| `observability.slo.error-budgets` | Conceptual SLI/SLO lesson and deterministic reliability-budget investigation practice | Good calculation and incident reasoning path. The practice consumes simulated telemetry and does not configure an SLO backend. |
| Distributed tracing | OpenTelemetry references, architecture guidance, and supplied traces in the simulated reliability practice | No existing practical path configured instrumentation, exported spans, propagated W3C context across a service boundary, or verified span parentage. |

## Data model decision

Add `observability.tracing.propagate-context`. Existing observability IDs describe log retrieval, container metrics, user-impact alarms, platform-event correlation, and SLO/error-budget management. None asks a learner to initialize tracing instrumentation, propagate context across HTTP, verify trace relationships, and assess safe span attributes. This is a distinct demonstrable skill rather than a duplicate.

The new competency depends on `observability.logs.find` and `foundations.networking.model`, links to the lesson and practice, and specifies observable criteria. No existing IDs were renamed or repurposed.

## Changes

1. Added a platform-neutral distributed tracing lesson covering SDK setup, HTTP context propagation, trace/log correlation, sampling, exporter behavior, attribute cardinality, and data sensitivity.
2. Added a local Compose practice with two instrumented Node.js services and Jaeger. A normal request and a deterministic downstream delay expose successful and failed traces.
3. Published the practice in the existing observability and practice indexes.
4. Added a bounded test script that checks the normal 200 and delayed 503 paths and removes only its own Compose project.

## Security, cost and limits

- The exercise creates no AWS resources and requires no AWS credentials.
- Containers run unprivileged with no host mounts. The Compose network is internal; the checkout service and Jaeger UI bind to loopback only.
- It downloads pinned Node/OpenTelemetry and Jaeger images and packages, consuming local disk, CPU and network bandwidth.
- The example exports directly to local Jaeger. It does not include a Collector, TLS, authentication, persistent storage, production sampling or a highly available backend.
- The deterministic services do not perform a real purchase or reservation. Timeout and delay values are demonstration parameters only.
- Trace and structured log data remain local. The lesson warns against adding credentials, request bodies, personal data, raw URLs or unbounded attributes.

## Validation

- `npm run check:content`: passed, 0 errors and 0 stale pages.
- `npm run check:yaml`: passed, 9 YAML files.
- `node --check` for the instrumentation, service and trace verifier: passed.
- `bash -n` for the local lab runner: passed.
- `npm test -w @container-atlas/website`: passed, 296 tests across 62 suites.
- `npm run build -w @container-atlas/website`: passed, 205 pages generated.
- `npm run test:built -w @container-atlas/website`: passed, 39 tests across 15 suites.
- Lab dependencies: 71 packages audited, 0 vulnerabilities.
- End-to-end lab run with Podman Engine 6.2.1 and Docker Compose 5.7.1: passed. Jaeger 2.23.0 received the successful and delayed traces; the validator confirmed six spans in each trace, the expected client/server parent-child chain, the 503 error and timeout event, and absence of URL query attributes.
- Normal checkout returned HTTP 200; delayed checkout returned HTTP 503 after the 800 ms client timeout while the inventory handler completed its 1,200 ms delay.
- The test runner removed only its uniquely named Compose project and verified the runs completed without AWS resources. The local image remains cacheable for reuse.

The build reported existing non-blocking warnings for the empty `i18n` collection, the duplicate `/404` route, and a client bundle over 500 kB. The root workspace `npm ci` also reported six moderate dependency advisories in the existing site dependency tree; the 71-package trace-lab dependency set reported zero vulnerabilities. No dependency changes were made to the site workspace.

## Follow-up

After the local exercise is run on the supported Finch setup, record the exact runtime and span verification. Keep the practice in draft until that evidence is reviewed; do not infer production readiness or verified proficiency from the local demonstration.
