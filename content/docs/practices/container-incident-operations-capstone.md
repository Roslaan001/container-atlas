---
title: "Capstone: investigate and recover from a container incident"
description: "Run a local container incident exercise from detection through recovery, evidence review, and a blameless postmortem."
sidebar:
  order: 24
atlas:
  type: practice
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: advanced
  environment: local
  services: [Containers, Kubernetes, Amazon ECS]
  competencies:
    - observability.alarms.user-impact
    - observability.events.correlate
    - observability.slo.error-budgets
    - foundations.distributed.resilience
    - kubernetes.architecture.control-loops
    - kubernetes.scale.troubleshoot
  references:
    - title: Google SRE Workbook, Postmortem Culture
      url: https://sre.google/workbook/postmortem-culture/
    - title: Google SRE Workbook, Implementing SLOs
      url: https://sre.google/workbook/implementing-slos/
    - title: Kubernetes, Debugging Applications
      url: https://kubernetes.io/docs/tasks/debug/debug-application/
  known_limitations:
    - The exercise uses local Docker, Finch, or Minikube labs and learner-recorded observations. Container Atlas does not collect or independently verify the evidence.
    - Incident timings and any service-level indicators are defined by the learner for a local exercise. They are not AWS or production telemetry.
    - A local recovery does not demonstrate the behavior of an AWS managed service, a production control plane, or a team incident process.
    - This capstone brief was reviewed against the linked lab documentation on 2026-12-26 without a recorded end-to-end execution.
  assessment:
    mode: scenario
    objective: Demonstrate an end-to-end incident response using observable local evidence, a bounded remediation, recovery verification, and a blameless postmortem.
    task: |
      Select one reproducible local incident exercise, establish the service and user impact before changing it, investigate the failure with evidence from at least two sources, restore the workload, verify recovery against the same user-facing signal, and produce a concise incident report and prevention plan.
    acceptance_criteria:
      - State the service boundary, expected behavior, and one user-facing SLI with its eligibility and success rules.
      - Record a baseline or state clearly why the selected local lab does not expose enough data to calculate a meaningful SLI.
      - Preserve at least two independent observations before making a change, and label observation, inference, and unknown separately.
      - Identify the failure mechanism and compare at least one plausible alternative explanation against the evidence.
      - Choose a bounded, reversible remediation with a security and rollback check.
      - Verify recovery with the same user-facing signal used to describe impact and confirm cleanup of lab resources.
      - Produce a blameless timeline, contributing conditions, and preventive actions with a measurable completion check.
      - Mark the submission self-assessed and distinguish local observations from AWS or production verification.
      - Do not use AWS credentials, create billable cloud resources, or include private host or infrastructure details.
    evidence: explanation
    evaluation: self-assessed
---

## Project brief

You are the on-call engineer for a small containerized service. A user-facing signal has degraded while at least one platform health signal may still look normal. Investigate the failure, restore service safely, and leave an incident record another engineer can use. The goal is to demonstrate an operating method, not to guess a hidden answer.

This capstone runs locally and creates no AWS resources. Choose one existing exercise and use its supplied broken state as the incident trigger:

- [Container health-check failure in Codespaces](/forge/codespaces-real-labs/) for a Docker Compose service that runs while its health check fails (or use the [local container health-check lab](/docker/local-container-health-lab/) if you prefer Docker or Finch locally).
- [Resource exhaustion in Codespaces](/forge/codespaces-real-labs/) for a bounded container memory failure.
- [Kubernetes networking troubleshooting in Codespaces](/forge/codespaces-real-labs/) for DNS, Service endpoint, route, or NetworkPolicy investigation in Minikube.
- [Kubernetes persistent storage troubleshooting in Codespaces](/forge/codespaces-real-labs/) for a claim or mount failure in Minikube.
- [Container image security in Codespaces](/forge/codespaces-real-labs/) if you want the incident to center on release risk and runtime controls.

Use only the lab resources and commands documented by the selected exercise. Do not read its solution or recovery section until you have saved your initial evidence and hypotheses. If the selected lab exposes only one evidence source, add a second independent source such as application logs, events, metrics, request output, container state, or manifest configuration.

## Constraints and safety

- Use a disposable local environment in your own Codespace or machine. Do not use a production cluster.
- Do not add AWS credentials, create AWS resources, run privileged containers, or mount sensitive host paths.
- Keep the failure bounded to the selected lab. Do not introduce extra fault tools or untrusted scripts.
- Capture only the evidence needed for the report. Redact private paths, usernames, tokens, hostnames, and account details.
- Preserve the initial output before remediation. Do not rewrite or fabricate evidence to match an expected result.
- Run the lab's cleanup and verification commands even if the exercise fails.

## Work sequence

### 1. Establish impact and scope

Write down the service boundary and the behavior a user expects. Define a user-facing signal with a clear success rule, for example a request that returns the expected response within the local service's stated deadline. State the observation window and denominator if you have enough request data to calculate an SLI.

If the chosen exercise does not expose request counts, latency, or a suitable user-facing check, say so. Use a direct request as a simple availability check, then record that it is a point-in-time signal rather than a statistically meaningful SLI. Do not treat Pod readiness, container state, or a passing process check as proof of user success.

### 2. Record the initial incident evidence

Before making changes, save a short timestamped timeline and at least two different observations. Select evidence that answers different questions, such as:

- whether the user-facing request works;
- whether the process or container is running and healthy;
- what logs, events, metrics, or traces report;
- what the manifest or runtime configuration asks for;
- whether dependencies, endpoints, storage, or node assignment are available.

For every item label it as **observed**, **inferred**, or **unknown**. State one plausible alternative diagnosis and the observation that would distinguish it from your leading hypothesis.

### 3. Remediate with control

State the action you intend to take before applying it. Explain why it addresses the observed mechanism, what security or reliability trade-off it introduces, and how you will reverse it. Change one relevant setting or resource at a time when the exercise allows. Keep the lab's limits intact.

If the first action does not work, record the result and update the hypothesis. Do not continue applying unrelated fixes until the service appears healthy.

### 4. Verify recovery

Repeat the same user-facing check used to describe impact. Also verify the underlying workload state and check that there are no remaining failure events. State what your checks establish and what remains unknown. Run the named cleanup procedure and record its verification result.

### 5. Write the incident report

Create a report that includes:

1. Incident summary and affected service boundary.
2. Impact definition, SLI or point-in-time check, and observation window.
3. Timestamped timeline with source labels.
4. Initial observations, leading hypothesis, alternative hypothesis, and missing evidence.
5. Remediation, rollback condition, and security considerations.
6. Recovery evidence using the same user-facing signal.
7. Cleanup verification.
8. Contributing conditions and blameless post-incident analysis.
9. Two or more preventive actions. Give each action an owner role, a due date you choose, and a measurable completion check.
10. Scope and provenance statement identifying local tools and confirming that no AWS environment was tested.

Avoid assigning blame to an individual. Describe how design, process, observability, or operational conditions allowed the failure or delayed its detection.

## Evaluation rubric

Use this rubric for self-review or a peer discussion. It is not an automatic score or a verified competency result.

| Area | Evidence of a strong submission | Weight |
|---|---|---:|
| Impact and signal | Defines user success, denominator and window when available, and states signal limits | 15 |
| Investigation | Uses independent evidence, separates observations from inference, and tests an alternative | 25 |
| Remediation | Chooses a bounded action, explains trade-offs, and records a rollback condition | 20 |
| Recovery and cleanup | Repeats the user-facing check, checks workload state, and verifies cleanup | 20 |
| Learning and prevention | Produces a blameless account and measurable preventive actions | 15 |
| Evidence provenance | Distinguishes local evidence from AWS or production validation and redacts sensitive details | 5 |

## Completion criteria

The capstone is complete when another engineer can follow the timeline, distinguish fact from hypothesis, understand why the remediation was selected, see evidence for recovery, and verify that the disposable lab resources were cleaned up. Keep the report and any artifacts in a repository you control. Container Atlas does not receive them.
