# Container Atlas learning model

## Learner journey

1. **Choose a starting point.** A short optional placement asks about Linux, Docker, Kubernetes, AWS and the learner's target outcome. It recommends a route and lets experienced learners skip demonstrated prerequisites.
2. **Learn a competency.** Lessons explain the concept and link prerequisites, official sources and related engineering work.
3. **Practise.** A local exercise or safe AWS lab produces a concrete result.
4. **Assess.** Questions check reasoning; practical tasks have validation criteria and feedback.
5. **Demonstrate.** The learner can complete an outcome without copying the lesson. Until evidence is assessed, this remains learner-reported.
6. **Continue.** The next eligible competency or path is recommended from the prerequisite graph.

No authentication is required to read. Initial placement and progress can remain in localStorage with export/import. A page view is never completion.

## Named learning paths

| Path | Entry point and sequence | Completion evidence |
|---|---|---|
| Complete AWS Container Beginner | Cloud/AWS basics → Linux → networking/Git/config → Docker → ECR → ECS introduction → Kubernetes/EKS introduction | Foundational knowledge check, build/containerize exercise, one ECS lab, one Kubernetes deployment exercise. |
| Docker and Container Fundamentals | Linux processes → images/OCI → Docker CLI/build → networks/storage/Compose → health/resources/security | Build optimized image, run/debug containers, explain runtime and limits. |
| AWS ECS Engineer | AWS IAM/VPC → ECR → ECS tasks/services → deployments/networking/scaling → observability/security/cost | Deploy, diagnose unhealthy service, validate access/logging and clean up. |
| AWS EKS and Kubernetes Engineer | Linux/networking/Docker → Kubernetes core → EKS access/nodes/network/storage → upgrades/operations | Deploy and troubleshoot a Kubernetes app, explain EKS identity and network path. |
| AWS Container Security Engineer | IAM/Linux/container security → registry/supply chain → ECS/EKS controls → policy/runtime/response | Threat model, secure build pipeline, scan/verify artifact, present least-privilege and runtime findings. |
| Container DevOps Engineer | Git/CI → image pipelines/ECR → IaC → ECS/EKS delivery → GitOps/rollback | Reproducible build/deploy pipeline and tested rollback. |
| Container SRE Engineer | Linux/networking/observability → ECS/EKS operations → SLI/SLO/alerting → incidents/DR/capacity | Investigate an incident with evidence, define an SLO and runbook, propose prevention. |
| AWS Container Architect | Workload requirements → service selection → AWS networking/identity → HA/DR/security/cost | Architecture comparison with assumptions, trade-offs, failure modes and cost drivers. |
| AWS Container FinOps | Pricing and cost model → ECS/EKS/Fargate/EC2 drivers → tagging/idle/capacity → budgets/optimization | Explain estimate assumptions, identify savings, validate no hidden ongoing charges. |
| AWS Container Application Developer | Application process/ports/signals → Docker/build → ECR → ECS/EKS deployment → health/config/secrets | Containerize app, implement graceful shutdown/health, deploy and diagnose release issue. |

Each path definition should state target learner, entry criteria, objectives, estimated duration range, ordered modules, lessons, exercises, assessments, milestones, completion evidence and recommended next paths. Estimate ranges only after content is sized; do not invent precise study hours.

## Beginner sequence authored for Milestone 2

The [Foundations overview](/foundations/) is the entry point for learners starting from zero. It sequences Linux CLI and administration, networking, cloud/AWS concepts, IAM/VPC, Git/configuration and application basics. The [Docker curriculum](/docker/) follows those prerequisites; [Kubernetes fundamentals](/kubernetes/) follows Docker and remains independent of EKS. Each linked outcome is represented in the competency graph, whose prerequisite edges drive generated role paths. Direct prerequisites are shown on lesson pages, and outcome criteria are available from the roadmap.

Knowledge pages are not evidence of completion. A learner should use the page exercise, inspect the stated result in a local environment where suitable, and mark a competency Demonstrated only when able to perform and explain it independently. New content remains Draft until an external technical review or actual local/AWS execution supports a stronger status.

## Prerequisite and skip behavior

- Keep prerequisite edges in `content/competencies/*.yaml` as the only competency dependency graph.
- A placement answer may suggest prior competency credit, but a learner should confirm a demonstrable outcome before skipping required work.
- Missing lesson coverage must be visible instead of silently omitted from a path.
- A path should show why a prerequisite matters (one sentence linked to the dependent outcome).
- Avoid forcing role paths to include every competency in a domain; explicit path modules should curate the intended scope.

## Assessment types

- Multiple choice and true/false: explain why every option is right or wrong.
- Scenario reasoning: use realistic symptoms, constraints and evidence; grade reasoning rather than vendor trivia.
- CLI tasks: give commands and expected observable criteria; do not claim execution when it is not run.
- YAML/configuration tasks: validate syntax and important semantic properties locally where feasible.
- Architecture challenges: require assumptions, a decision, trade-offs, risks and cost drivers.
- Troubleshooting: reveal evidence progressively and record the diagnostic sequence.
- Module/final assessment: sample linked competencies and disclose the threshold and retry policy.

## Practical competency evidence

An exercise is passed only when the stated validation criteria are met. Where browser automation cannot safely run a local or AWS environment, provide a learner-run verification command, expected observable state and submission checklist. Do not imply Container Atlas observed a learner's AWS account. Use labels such as “self-checked” or “evidence submitted” only when the workflow actually captured it.

## Progress states and persistence

Reuse the existing states:

- **Not started:** no work claimed.
- **Learning:** studying the explanation.
- **Practised:** completed steps once.
- **Demonstrated:** can perform and explain the competency independently.

Persist in localStorage, offer versioned export/import, recover from blocked storage, and keep public content readable. Any new assessment attempt record should store minimal data locally and document exactly what it contains. Do not add account systems or analytics as a prerequisite.
