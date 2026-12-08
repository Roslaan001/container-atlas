# Container Atlas comprehensive gap closure audit

**Audit snapshot:** 7 December 2026

**Repository revision:** `bfc9099` (`container-atlas-beginner-curriculum`)

**PR #49:** open against `main`; GitHub currently reports mergeability as `CONFLICTING`.

**Scope:** repository implementation and content, with the current working tree distinguished from the PR branch. No AWS resources were created and no live production site interaction was used as evidence.

## Executive assessment

Container Atlas already has a substantial static-first AWS container reference site, a content collection with review-status metadata, a 141-node competency graph, service decision and cost tools, ten published AWS labs, seventeen incident investigations, and browser-local competency tracking. The site is not a blank slate and does not need a wholesale architectural rebuild.

PR #49 adds an important beginner entry point: 27 lessons spanning foundations, Docker and independent Kubernetes, three curriculum overview pages, 28 competency definitions, richer competency metadata, and curriculum integrity checks. The new lessons are substantive starting material, but all remain `draft`; the overviews and graph do not yet provide an end-to-end, assessed learning course. The current PR does not deliver runnable local Docker/Kubernetes labs, a new assessment engine, or a path-specific progression model.

The central gap is integration and proof of learning. The repository represents Knowledge, Learning and Engineering, but the relationships are uneven: page-to-competency references are checked; curriculum sequencing exists in overview prose; paths are generated from role tags; lab relationships are not populated in competency `related_labs`; and written assessment criteria are not executable assessments. A learner can read, track their own state and inspect practical material, but cannot yet demonstrate a consistent, independently verifiable competency journey from zero to ECS/EKS operations.

## Snapshot and evidence boundaries

- `git diff origin/main...HEAD` shows PR #49 changes 89 files (+3,910/−106), including the curriculum, competency graph, checks and the earlier architecture/audit documents at repository root.
- PR #49 is **OPEN**, base `main`, head `container-atlas-beginner-curriculum`; the GitHub API reports `mergeable: CONFLICTING`. This is a delivery blocker to resolve before treating the branch as integrated.
- The local worktree also has user changes and untracked additions in ECS/EKS docs, sandbox docs, incident evidence, and two lab directories. Those are **not part of PR #49** and are not counted as merged or established product capabilities in the baseline findings. Preserve and review them separately.
- During the audit, `apps/website/test/chooser.test.ts` also appeared as modified in the worktree. It was not edited by the audit. All working-tree changes remain unstaged and untouched.
- Tracked PR-branch inventory: 165 Markdown/MDX documents; 104 lessons, 17 incidents, 12 lab pages, 7 practice pages, 2 concepts and 23 meta pages. The current worktree adds two untracked draft lab pages, bringing its file count to 167. The branch’s five pages using `draft: true` are excluded from publication. Frontmatter `atlas.status: draft` is a review state and does not itself hide a page.
- Current worktree status inventory: 40 `aws-verified`, 49 `locally-tested`, 78 `draft` (the two untracked lab pages are draft). “AWS-verified” is a repository content label; this audit did not independently repeat those AWS executions.
- Competency inventory: 141 nodes across 16 domains. No missing competency IDs, dangling prerequisites or prerequisite cycles were found by the existing integrity test in the prior recorded run; the current `npm run check` is being rerun for this snapshot.
- The path/lab counts and implementation claims below were checked in the page sources and content metadata, not inferred from navigation labels.

## What the platform currently offers

### Knowledge

The site is an Astro/Starlight static documentation application. Canonical content lives under `content/docs/`; competencies live in YAML under `content/competencies/`. The existing reference is strongest in AWS service operations: ECS, EKS, ECR, Fargate, Batch, Lambda, Elastic Beanstalk, ROSA, cost controls, incidents and operational practices. Content metadata distinguishes draft, locally tested and AWS-verified material, records review information, and supports prerequisites and competency references.

PR #49 adds Foundations, Docker and Kubernetes overview pages and 27 lessons (`content/docs/foundations/`, `content/docs/docker/`, `content/docs/kubernetes/`). These are useful conceptual and command-oriented lessons, but their frontmatter status remains draft. A lesson page is not evidence that every topic in the requested curriculum is taught to the required practical depth. The matrix records individual topic gaps and review needs.

### Learning

`apps/website/src/pages/paths.astro` generates seven broad role paths from competency role tags and eight service roadmaps from content relationships. `apps/website/src/pages/roadmap.astro` displays the competency map. Progress in `apps/website/src/progress.ts` is browser-local, exportable/importable and uses Not started, Learning, Practised and Demonstrated states.

There is no onboarding or placement assessment, no set of the ten requested curated learning paths as explicit course definitions, and no implemented quiz/scenario/practical grading system. A learner can set “Demonstrated” themselves; it means self-reported progress, not an evaluated pass. Most of the 141 competency nodes do not carry the newer explicit assessment criteria and related lesson/path fields added for the 31-node beginner milestone subset.

### Engineering

The site currently exposes ten non-draft lab pages, all with AWS as the run target; eight carry `aws-verified` and two carry `draft` review status while still being published. Lab metadata and the lab catalogue surface cost, residual hourly cost, required permissions, duration, prerequisites, cleanup and verification details. This is a strong safety foundation, though individual lab quality and reproducibility must continue to be reviewed per lab.

There are seventeen incident pages and an `IncidentInvestigation` component that progressively reveals evidence and supports hypothesis selection. This is a useful interactive presentation, but it does not persist or grade competency, and static answer content may still be discoverable outside the interaction. There is no comparable general-purpose quiz/assessment system and no published local Docker/Kind/Minikube lab path in the checked published lab catalogue.

### Product and operations

The service chooser, cost estimator, Starlight search/navigation, responsive styling, content checking, link checking, built-site tests, CI and scheduled external-link/freshness checks are implemented. The static site remains publicly readable without a learner account. The optional hosted sandbox is a separate, more operationally sensitive product capability described in ADR 0004; it uses GitHub sign-in and AWS sandbox infrastructure, with session/cleanup controls. It is not a prerequisite for reading the site.

## Strengths

1. **Static-first fundamentals are sound.** ADRs document the public static site, no required account connection, competency graph and optional sandbox. The default reading experience has no database or learner login dependency.
2. **The content model supports trust and safety.** Lab schemas require cost, permission and cleanup information; review status and last-reviewed metadata are represented; the content checker can flag stale material.
3. **There is real AWS operational depth.** Existing service content, labs and incident investigations extend well beyond introductory service summaries.
4. **The competency graph is useful and testable.** The loader and integrity tests validate IDs, prerequisite references/cycles and lesson references. The new curriculum links its lessons to competencies and adds criteria for its milestone subset.
5. **Progress does not overclaim automatic assessment.** Browser-local state gives learners a lightweight way to track progress and export/import it. The UI should continue to label self-reported states clearly.
6. **Cost and cleanup are part of lab design.** Estimates, residual charges, permissions and cleanup are first-class fields rather than afterthoughts.
7. **Contribution workflow exists.** `CONTRIBUTING.md`, issue forms, PR template, contributor records and ADRs provide a base for external contribution.

## Most important deficiencies

### P0: integration and publication controls

- Resolve PR #49’s merge conflict before merging or using its work as baseline.
- The new beginner lessons are draft status and not yet a verified beginner curriculum. There is no complete, review-approved route that begins at zero and ends with an evidenced local container deployment.
- `atlas.status: draft` is not equivalent to `draft: true`; status-draft pages can be public. Authors and reviewers need a clear publish policy and the UI must not imply reviewed content is production validated.
- The new graph metadata does not yet establish competency-to-lab relationships: `related_labs` is empty for the beginner competencies. Cross-layer integrity is only partially enforced.

### P1: demonstrated learning and practice

- No structured learner onboarding or placement recommendation.
- The ten target pathways are not implemented as explicit, ordered learning-path data. Existing role paths are dynamically assembled from role tags and service roadmaps.
- No implemented quizzes, scenario assessment engine, command/YAML evaluator, practical submission rubric workflow, or capstone scoring.
- No published local-first Docker and Kubernetes guided labs, despite these being the most accessible safe exercises for beginners.
- “Demonstrated” progress is a user-selected state and should not be interpreted as evidence of competency.

### P1: curriculum completeness and technical depth

- Several foundation lessons group many topics in one page; broad coverage labels can exceed the demonstrated depth. Linux troubleshooting/SSH/services/resource management, networking firewall/routing/NAT/load balancing, and AWS billing/operations need explicit progression and practice.
- The independent Kubernetes section has seven draft lessons. It gives a conceptual sequence but lacks published local lab execution and several explicit competencies such as Ingress/Gateway API detail, network policies, quotas/PDBs, admission controls, upgrades and backup/restore.
- Docker lessons cover major concepts, but no published guided practice validates building, inspecting, debugging and optimising images and multi-container workloads.
- Knowledge remains uneven across ECR/ECS/EKS, general security, supply chain, IaC/CI/CD, observability/SRE and advanced architecture. Consult the gap matrix for topic-level entries.

### P2/P3: maturity and specialist breadth

- Some expected services and advanced tools are missing or need a current relevance review (including App Runner and Lightsail Containers). Their status should be confirmed against official AWS service documentation before content work is prioritized.
- Prometheus/Grafana/OpenTelemetry, SLO/error budget practice, GitOps, Terraform/CDK and software supply-chain verification require coherent instructional and practical tracks.
- Automated browser accessibility, viewport/responsive and external-source freshness assurance is limited; code-level responsiveness is not the same as verified browser usability.
- Public roadmap/release policy, Code of Conduct, content ownership and independent review workflows need explicit governance.

## The actual blocker to a credible competency claim

Today a reader can follow links, run some AWS labs, explore incident cases and record progress. The system does not establish a verifiable chain from a competency to (a) canonical lessons, (b) ordered path placement, (c) an implemented assessment, and (d) a lab/project/incident with observable acceptance criteria. The architecture is present conceptually; enforceable, content-wide relationships and evidence are incomplete.

## Architecture recommendation

Keep Astro/Starlight, the static content collections, YAML competency graph and local-first progress model. Avoid adding a required learner database or login. Define explicit path and assessment metadata in repository content, reference canonical lessons rather than copy explanations, and extend integrity checks to validate every relationship. Give engineering artifacts competency IDs and measurable validation criteria. Keep the hosted sandbox optional, isolated and governed by its own threat, privacy, cost and cleanup review.

The detailed current-state analysis is in [architecture review](architecture-review.md); requirements and evidence are in the [gap matrix](comprehensive-gap-matrix.md); sequencing and acceptance criteria are in the [roadmap](../roadmap/gap-closure-roadmap.md); totals are in the [coverage summary](coverage-summary.md).

## Validation status

`git diff --check` passed. `npm run check` failed in the website unit-test stage: content validation passed (0 errors, 0 stale pages), six of seven test files passed, but `test/integrity.test.ts` exited with code 1. Node’s test runner reported only a generic `test failed` for that file, so the inner failing assertion was not identified in the runner output. The combined command therefore stopped before its build/link stages. Those stages were run separately after the build completed: production build passed with 168 pages; internal links passed with 0 broken links; built-site tests passed 35/35. Build emitted existing warnings for the empty `i18n` collection and `/404` route collision with the catch-all route. `git diff --check` passed after the audit documents were created.

Separate sandbox validation passed: broker tests 19/19 and `cfn-lint sandbox/infra/*.yaml labs/*/stack.yaml evidence/*/stack.yaml` exited successfully. The cleanup function Python tests were not run because `pytest` is not installed in the environment (`python3 -m pytest --version` reported `No module named pytest`). No live AWS lab, external-link job, browser-based accessibility audit or cross-device persistence check was performed.

The current official AWS documentation for [ECS Managed Instances](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/ManagedInstances.html), [EKS Auto Mode](https://docs.aws.amazon.com/eks/latest/userguide/automode.html), [App Runner](https://docs.aws.amazon.com/apprunner/) and [Lightsail container services](https://docs.aws.amazon.com/lightsail/latest/userguide/amazon-lightsail-creating-container-services.html) was checked to confirm these have current official documentation. This is a relevance/status check only; it is not a complete service feature or pricing verification. Detailed instructional content and limits still need dated source review.
