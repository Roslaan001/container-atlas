# Reliability budget burn: self-review

**Scope:** completed the deterministic scenario in `content/docs/practices/reliability-budget-burn.md` on 2026-12-26. All incident measurements below are supplied fictional inputs, not telemetry collected from AWS or a production service.

## Impact and budget

- SLI: successful eligible `POST /checkout` requests completed within the two-second deadline, divided by all eligible requests, over the rolling 30 days. Target: at least 99.9%.
- Allowed bad requests: 20,000,000 × (1 − 0.999) = **20,000**.
- Consumed: 15,400 / 20,000 = **77%**; remaining: **4,600** bad requests.
- During the supplied 15-minute window, 3,600 / 18,000 requests were bad (**20%**): 3,060 returned 5xx and 540 timed out. p95 was 2.410 s and p99 was 4.980 s, both beyond the two-second success deadline. Six of six Ready replicas do not contradict this: readiness says probes passed, while customer requests still waited on the inventory dependency and failed or exceeded their deadline.

## Diagnosis and response

The correlated trace spends 2,251 ms in `inventory.reserve`: three attempts of 751, 750 and 750 ms. The request totals 2,269 ms; `checkout.write_order` was not reached. Revision 42 completed at 10:02, dependency p95 rose at 10:03 and the 5xx threshold was crossed at 10:05. The retry change is a plausible contributor: three serial timeouts consume the request deadline and may add dependency load. This timeline does not prove causation. A discriminating check is to compare dependency-side request rate, outcomes and latency for revision 42 against revision 41 over the same interval, while checking for other changes.

For reversible recovery, stop the retry amplification first (feature flag or rollback to the prior revision) and keep the change bounded to the affected service. Confirm recovery using the same request-based SLI and deadline, plus 5xx/timeout rates and inventory saturation; do not use Ready replicas alone. In the blameless review, record the timeline, customer impact, budget burn, decision points, and follow-up owners without assigning fault.

Three 750 ms attempts plus local work already exceed the 2 s deadline in the supplied trace, before useful response handling. One scenario-specific proposal is a single initial dependency attempt with a 700 ms cap, at most one retry only when the remaining end-to-end deadline permits (for example, after a short randomized backoff), and a reserved 300 ms for validation, order work and response handling. This is a starting budget for the scenario, not a universal production setting; validate it against measured latency distributions and downstream contracts.

Retry only transient, explicitly retryable outcomes (such as selected connection failures or 5xx responses), with a strict total-attempt cap of two, exponential backoff with jitter, and no attempt that cannot finish usefully before the request deadline. Do not retry an unknown-outcome `inventory.reserve` side effect until the API guarantees idempotency or accepts a stable key reused across attempts and can return the original result. The packet contains no such evidence.

Use a bounded concurrency limit for calls to inventory (and reject or shed excess work quickly rather than allowing an unbounded queue). Watch in-flight calls, queue/rejection counts, dependency latency and error rate to confirm the control reduces pressure without hiding customer failures. These are recommendations from the exercise, not applied production controls.

**Assessment:** self-assessed scenario completed. It does not establish an AWS deployment or independently verify a competency.
