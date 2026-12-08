# Container Atlas — Comprehensive Audit Summary

**Snapshot:** 7 December 2026 · **Revision:** `bfc9099` · **PR #49:** open; GitHub reports merge conflicts.

## Executive summary

Container Atlas already has a useful static-first AWS container reference site, 141 competencies, service selection and cost tools, local progress tracking, AWS labs, and incident investigations. It does not need a wholesale rebuild.

PR #49 adds 27 beginner lessons across Foundations, Docker and independent Kubernetes, three overview pages, 28 competencies, and graph integrity checks. The lessons are still marked `draft`. The main gap is connecting canonical knowledge to ordered learning paths, implemented assessments, and practical work that provides evidence of competency.

The local worktree contains uncommitted user changes and two untracked draft lab pages. They are excluded from the PR baseline and were left untouched. PR #49 is not merged and currently has merge conflicts.

## Current coverage

| Area | Status | Evidence and main gap |
|---|---|---|
| Knowledge | Partial | 165 tracked content pages cover many AWS services and operations. Beginner lessons exist but are drafts; depth is uneven across foundations, Docker, Kubernetes, security, DevOps and SRE. |
| Learning | Partial | Competency map, seven role-based paths, eight service roadmaps and browser-local progress exist. The ten intended curated paths, onboarding and implemented assessment system are missing. |
| Engineering | Partial | Ten published AWS labs and seventeen incident investigations exist. Local-first Docker/Kubernetes practice and broad competency-to-lab links are missing. |
| Product and UX | Partial | Astro/Starlight search, navigation, chooser, estimator and responsive styles exist. Browser-based accessibility and mobile validation were not performed. |
| Technical quality | Good base, incomplete contracts | Content, link, build, unit and built-site checks exist. Cross-layer graph completeness and browser accessibility are not fully enforced. |
| Open source | Partial | Contribution guide, issue/PR templates, contributor records and ADRs exist. Code of Conduct, release/version policy and content ownership need definition. |

Tracked content includes 104 lessons, 17 incidents, 12 lab pages, 7 practices, 2 concepts and 23 meta pages. The current worktree adds two untracked draft labs. The current status inventory is 40 `aws-verified`, 49 `locally-tested` and 78 `draft`; these labels were not independently re-executed by this audit. `atlas.status: draft` is an editorial status and does not itself hide a route; `draft: true` controls publication.

## Principal gaps

- **Foundations:** Linux, networking and AWS introductions exist, but a beginner still needs clearer sequencing and practice for system administration, routing/firewalls, IAM, VPC traffic flow, billing and cost controls.
- **Docker:** Core lessons cover architecture, images, builds, networking, storage, Compose, security and runtimes. A published local lab sequence does not yet prove that a learner can build, inspect, debug and optimize containers independently.
- **Kubernetes:** Seven independent draft lessons establish a starting sequence. Local cluster labs and explicit coverage/practice for network policy, storage, scheduling, quotas, disruption budgets, admission, upgrades and recovery remain incomplete.
- **AWS container services:** ECS, EKS and ECR have substantial reference material, but curated end-to-end learning paths and practical evidence are limited. App Runner and Lightsail lack sections; current official docs exist, but proportional coverage should be decided by relevance.
- **DevOps and IaC:** Git content exists; comprehensive container pipelines, artifact promotion, Terraform/CDK, Helm and GitOps paths and labs are missing or partial.
- **Security and SRE:** Existing security and observability content is useful but does not yet form complete assessed tracks for SBOM/signing, policy enforcement, runtime security, tracing, SLOs, incident response and disaster recovery.
- **Assessment:** Written criteria on 31 beginner milestone competencies are metadata, not an implemented assessment. Learners can self-select “Demonstrated”; the product does not verify that claim.
- **Cross-layer integrity:** Lesson-to-competency references are tested. Competency-to-lab relationships are mostly empty, and paths, assessments, projects and incident exercises are not comprehensively linked and validated.

## Architecture review

Keep Astro/Starlight, Markdown/MDX content, YAML competencies, static deployment and browser-local progress. Public reading should not require an account. Keep the hosted AWS sandbox optional and isolated; its GitHub identity, AWS resources, budget and cleanup responsibilities merit separate operational and privacy review.

Use competencies as the shared link between three layers:

1. **Knowledge:** canonical explanations, references, examples and review status.
2. **Learning:** explicit ordered paths, prerequisites, milestones and assessments that reference canonical content.
3. **Engineering:** labs, projects and incidents that reference the same competencies and define observable acceptance criteria.

Extend integrity checks to validate all layer relationships, path order, prerequisite cycles, orphan content and duplicate IDs. Keep authored rubrics distinct from evaluated results; never award demonstrated competence from page views or unchecked criteria.

## Remaining roadmap

| Milestone | Priority | Complexity | Outcome |
|---|---:|---|---|
| 0. Resolve PR #49 conflicts; clarify publication/review status; establish clean CI baseline | P0 | Small | Trustworthy baseline and honest content labels |
| 1. Create an ordered beginner Foundations route with checkpoints | P1 | Medium | A new learner can start at zero and understand prerequisites |
| 2. Add reproducible local Docker labs | P1 | Medium | Build, run, inspect, debug, network, persist and optimize containers without AWS |
| 3. Complete AWS fundamentals and ECR bridge | P1 | Medium | Explain identity/network/cost boundaries and publish/pull images safely |
| 4. Curate and assess an ECS engineer path | P1 | Large | Deploy, operate, secure and troubleshoot ECS using existing content and labs |
| 5. Add local Kind/Minikube Kubernetes labs | P1 | Large | Learn upstream Kubernetes before EKS and demonstrate core operations locally |
| 6. Curate an EKS engineer path | P1 | Large | Connect Kubernetes prerequisites to EKS identity, networking, storage and operations |
| 7. Implement path/assessment data and enforce cross-layer relationships | P1 | Large | Learner progress and competency evidence are explicit and auditable |
| 8. Add progressive projects and safe incident simulations | P1 | Large | Demonstrate build, deployment, diagnosis, remediation and cleanup |
| 9–14. Add CI/CD and IaC, security supply chain, SRE/observability, architecture/FinOps, service relevance review and open-source governance | P2 | Medium–Large | Expand depth after the core beginner-to-ECS/EKS journey works |

## Validation performed

- `npm run check`: **failed** in `test/integrity.test.ts`. Content check passed (0 errors, 0 stale pages); six of seven test files passed. The runner returned only a generic failure, so the inner assertion remains unidentified.
- Production build: **passed**, 168 pages. Existing warnings: empty `i18n` collection and `/404` route collision with catch-all.
- Internal links: **0 broken**. Built-site tests: **35/35 passed**.
- Sandbox broker tests: **19/19 passed**. CloudFormation lint: passed.
- Cleanup Python tests were not run because `pytest` is unavailable. No AWS labs, external-link workflow, or browser-based accessibility checks were run.
- `git diff --check` passed. Audit-only work did not change source code or stage/commit the user’s working-tree changes.

## Detailed source documents

- [Full topic-by-topic gap matrix](comprehensive-gap-matrix.md)
- [Architecture review](architecture-review.md)
- [Coverage summary](coverage-summary.md)
- [Full roadmap](../roadmap/gap-closure-roadmap.md)

## Current official AWS references checked

[ECS Managed Instances](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/ManagedInstances.html) · [EKS Auto Mode](https://docs.aws.amazon.com/eks/latest/userguide/automode.html) · [App Runner](https://docs.aws.amazon.com/apprunner/) · [Lightsail containers](https://docs.aws.amazon.com/lightsail/latest/userguide/amazon-lightsail-creating-container-services.html).

These sources confirm current official documentation exists; they do not constitute full feature or pricing verification.
