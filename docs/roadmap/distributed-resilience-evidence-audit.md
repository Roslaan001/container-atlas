# Distributed Resilience and Reliability Evidence Audit

**Audit date:** 2026-12-16
**Base:** `main` at `35e0e31`
**Scope:** Existing competency-to-content links for distributed request resilience and service reliability.

## Summary

The repository already has meaningful conceptual material for deadlines, retry safety, exponential backoff with jitter, overload controls, SLIs, SLOs, error budgets and incident response. It also has a substantial deterministic simulated reliability incident.

The evidence gap is specific: `foundations.distributed.resilience` was connected only to a conceptual lesson, while the existing reliability practice already contains dependency timeouts and retry evidence but did not assess safe retry decisions or bounded overload behavior. The practice now links to this existing competency and includes those assessment criteria. No new competency, schema or migration is needed.

## Existing coverage inventory

| Competency or area | Existing content | Audit finding |
|---|---|---|
| `foundations.distributed.resilience` | `content/docs/foundations/distributed-resilience.md` | Strong conceptual lesson on deadline budgets, transient errors, idempotency, bounded retries, jitter, concurrency limits, queues, load shedding and signals. No linked practice or assessment. |
| `observability.slo.error-budgets` | `content/docs/observability/sli-slo-error-budgets.md` and `content/docs/practices/reliability-budget-burn.md` | Existing practice includes deterministic request metrics, a trace, logs, release timeline, error-budget calculation, causal uncertainty and recovery review. It is explicitly simulated and self-assessed. |
| Incident operations | ECS circuit-breaker, EKS consolidation, Fargate Spot and other incident reports | Realistic platform incidents exist, but none was linked to `foundations.distributed.resilience` or assessed the cross-service retry contract as a learner deliverable. |

## Change and data model

The reliability-budget practice now also maps to `foundations.distributed.resilience`. Its scenario requires the learner to:

- Compare 3 × 750 ms dependency attempts with the 2-second end-to-end deadline.
- Treat `inventory.reserve` retry safety as unknown until the side-effect/idempotency contract is established.
- Propose eligible retry errors, bounded attempts, exponential backoff with jitter, and deadline-aware stopping.
- Select an overload control and identify signals that show whether it protects the dependency.

The exercise uses supplied simulated telemetry only. Its existing self-assessed mode and trust metadata remain in place. It does not run code, connect to AWS or claim independently verified proficiency.

## Security, risks and limits

- No credentials, user files, external services or billable AWS resources are used.
- The new competency link improves discoverability but does not independently verify the learner's work.
- The scenario intentionally omits the reservation API contract and dependency-side telemetry. Strong answers must preserve that uncertainty rather than claim a retry is safe or that the release caused the incident.
- Production timeout, retry and concurrency values cannot be selected from this constructed scenario; they require service latency, capacity and API-contract evidence.

## Validation

The website test suite passed: 296 tests, 62 suites, 0 failures. The static build completed with 202 pages. It emitted non-blocking warnings for a large client chunk, the empty `i18n` collection and the `/404` route conflict. The modified Atlas frontmatter parsed as YAML, the new competency ID is present in the canonical graph, and `git diff --check` passed. No application code, dependency or competency schema change was required.

## Follow-up

After this practice is reviewed, continue the Phase 4 audit with capacity and performance engineering coverage. Check existing resource and autoscaling competencies for practical paths before proposing new competency IDs.
