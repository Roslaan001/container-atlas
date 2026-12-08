# Container Atlas gap closure roadmap

This roadmap sequences the findings in [the comprehensive gap matrix](../audits/comprehensive-gap-matrix.md). It preserves the current Astro/Starlight static-first architecture and keeps learner sign-in optional. Estimates are relative engineering complexity, not calendar promises.

## Delivery baseline

Before new product milestones, resolve PR #49’s GitHub merge conflict and establish the merged baseline. Keep the current uncommitted ECS/EKS/sandbox/evidence work separate until reviewed and intentionally included. Draft lessons should not be described as verified curriculum. Do not create AWS resources as part of roadmap planning; any AWS lab must remain opt-in with explicit cost, permissions and cleanup controls.

## Milestones

| Milestone | Objective and scope | Dependencies | Priority | Complexity | Acceptance criteria / verification |
|---|---|---|---|---|---|
| 0. Baseline integrity and editorial gates | Resolve PR conflict; confirm CI; document visible-vs-review status; review currently published draft-status lessons/labs; keep optional sandbox isolated. | Current PR branch and maintainer review | P0 | Small | Main branch has passing project and sandbox CI; no merge conflict; published pages have unambiguous status; lab cost/permissions/cleanup fields are complete. |
| 1. Beginner foundation learning route | Turn foundations into an ordered zero-experience sequence; close Linux/networking/AWS fundamentals; provide setup and concept checks; connect existing draft lessons to competency outcomes. | Milestone 0; existing Foundations content | P1 | Medium | A new learner can identify a start, understand prerequisites and finish foundation checkpoint; each step links to canonical content and has an outcome. |
| 2. Local Docker practice | Add reproducible Docker build/run/inspect/debug, networking, storage, Compose and optimization exercises; use existing lessons as canonical explanation. | Milestone 1; supported local Docker environment | P1 | Medium | All exercises run without AWS credentials, have clean setup/teardown, expected outputs, failure recovery and version notes; competency references are checked. |
| 3. AWS foundations and ECR bridge | Complete identity, VPC, EC2, storage, logging and billing fundamentals needed for container deployment; strengthen ECR auth, publishing, scanning and image lifecycle tasks. | Milestones 1–2 | P1 | Medium | Learner can explain account/Region/identity/network boundaries and push/pull/secure an image using a cost-aware, cleanup-verified exercise. |
| 4. Curated ECS engineer path | Convert ECS service knowledge into ordered deploy, observe, troubleshoot, secure and optimize milestones; integrate existing verified labs and incidents. | Milestones 1–3; ECS content review | P1 | Large | Path has explicit audience/prerequisites, path data, outcomes, labs, scenario assessment and capstone rubric; all ECS graph relationships validate. |
| 5. Independent local Kubernetes course | Teach Kubernetes before EKS; add Kind or Minikube lab sequence for workloads, Services/DNS, configuration, storage, scheduling, RBAC and troubleshooting. | Milestones 1–2; version support decision | P1 | Large | Learner deploys and troubleshoots locally; course covers upstream concepts independent from AWS implementation; reset and cleanup verified. |
| 6. Curated EKS engineer path | Add EKS-specific identity, VPC CNI, add-ons, storage, ingress, upgrades, observability, security and operations after Kubernetes checkpoint. | Milestone 5; EKS official-source review | P1 | Large | Path makes upstream/AWS responsibilities clear; one safe AWS or simulated capstone has cost limits and verified cleanup. |
| 7. Path and assessment model | Add explicit content-backed path definitions and a lightweight assessment model; connect competencies to lessons, assessments, labs, incidents and projects. Keep progress local-first and label self-reported states. | Milestones 1–6; architecture review | P1 | Large | Path order/prerequisites and all cross-layer IDs are validated in CI; answer feedback is explanatory; no competency marked evaluated without evidence. |
| 8. Progressive projects and incident simulations | Build beginner/intermediate/advanced projects, capstone rubrics and safe local incident/failure simulations; extend incident investigation evidence and reveal flow. | Milestones 2, 4–7 | P1 | Large | At least one progression project per level; every scenario has reset, expected evidence, diagnosis, root cause, fix, prevention and assessment criteria. |
| 9. Container DevOps and IaC | Add GitHub Actions and AWS-native CI/CD guidance, artifact promotion, rollback, Terraform/CloudFormation/CDK comparisons, Helm/Kustomize and GitOps labs. | Milestones 3–8 | P2 | Large | An end-to-end pipeline deploys an immutable artifact, scans it, reports outcome and supports rollback; credentials and teardown are documented. |
| 10. Security and supply chain | Build coherent threat-model → image scan → SBOM/provenance/signing → admission/runtime policy path spanning ECS and Kubernetes. | Milestones 2, 4, 6, 9 | P1 | Large | Learner can reject an untrusted/vulnerable artifact and apply a least-privilege runtime policy using reproducible evidence. |
| 11. Observability and SRE | Add metrics/logs/traces, Prometheus/Grafana/OpenTelemetry, SLO/error-budget, capacity, incident and DR exercises. | Milestones 4, 6, 8 | P2 | Large | Capstone includes a service objective, useful alert, trace/log diagnosis, recovery runbook and failure test. |
| 12. Architecture and FinOps depth | Improve service choice, multi-AZ/multi-region, multi-account, migration, cost assumptions, sensitivity analysis and workload-specific architecture. | Milestones 4, 6, 9–11 | P2 | Medium | Decision scenarios expose tradeoffs; estimates clearly state source date and assumptions and are never presented as bills. |
| 13. Wider AWS service relevance review | Review Lambda container images, Batch, Beanstalk, ROSA, App Runner, Lightsail and newer/changed services; produce include/defer decisions before adding broad coverage. | Milestone 12; current official sources | P2 | Small | Each service has a dated relevance decision; stale/deprecated claims are updated or removed. |
| 14. Open-source sustainability and quality | Add code of conduct, release/version policy, ownership/review map, content/lab templates, browser accessibility and contribution-oriented issue labels. | Milestones 0–13; maintainer capacity | P2 | Medium | A new contributor can add reviewed content/lab; CI covers internal links, graph, accessibility basics, build and artifact metadata. |

## Dependency order

```mermaid
flowchart TD
  M0[0 Baseline and editorial gates] --> M1[1 Foundations route]
  M1 --> M2[2 Local Docker practice]
  M1 --> M3[3 AWS foundations and ECR]
  M2 --> M5[5 Local Kubernetes course]
  M3 --> M4[4 ECS path]
  M5 --> M6[6 EKS path]
  M2 --> M7[7 Path and assessment model]
  M4 --> M7
  M5 --> M7
  M6 --> M7
  M7 --> M8[8 Projects and incidents]
  M8 --> M9[9 DevOps and IaC]
  M9 --> M10[10 Security supply chain]
  M8 --> M11[11 Observability and SRE]
  M10 --> M12[12 Architecture and FinOps]
  M11 --> M12
  M12 --> M13[13 Service relevance review]
  M0 --> M14[14 Open source and quality]
```

## Milestone definition of done

Every content milestone should meet the relevant editorial bar before publication:

1. Objectives and prerequisites are explicit, beginner terms are defined, and canonical knowledge is not duplicated in paths or labs.
2. A lesson connects to competencies; a learning path references lessons and assessment; an engineering artifact references the same competency and observable acceptance criteria.
3. Commands include environment/version context, expected results, safe failure behavior and troubleshooting.
4. AWS labs state required permissions, service use, cost assumptions, residual charges, cleanup and verification. AWS execution is claimed only if actually run.
5. Vendor-sensitive details cite official documentation and record review date, Region/version/provider context where applicable.
6. Content integrity, unit tests, build, internal links and built-site checks pass; relevant accessibility and responsive checks are run and recorded.

## Recommended first implementation milestone

Start with **Milestone 0**, not new lesson volume: resolve the PR conflict, confirm the clean CI baseline, and make publication/review status unambiguous. Then deliver Milestone 1 as a bounded beginner route with measurable checkpoints. This prevents new material from expanding a curriculum whose completion and trust signals are not yet clear.
