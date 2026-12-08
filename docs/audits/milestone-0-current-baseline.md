# Milestone 0 — Current repository baseline and implementation proposal

**Snapshot:** 7 December 2026. No application source was changed for this report.

## 1. Git and worktree baseline

- Latest fetched `origin/main`: `9b9a3f5` (includes merged beginner-journey and AWS content/safety work).
- Latest fetched PR #49 head: `8b12231` (`fix: repair scheduled content link checks`).
- This checkout remains on `container-atlas-beginner-curriculum` at `bfc9099`; it has not been switched, reset, merged or rebased.
- PR #49 remains open. GitHub reports `CONFLICTING`; no conflict-resolution work was repeated.
- The worktree contains many user edits and untracked ECS/EKS labs, evidence, audit documents and tests. They were preserved. The inventory below describes the current filesystem where stated, not only committed content.

## 2. Verified content and graph state

Current filesystem inventory: 167 Markdown/MDX pages—104 lessons, 14 lab pages, 17 incidents, 7 practices, 2 concepts and 23 meta pages. There are 141 competencies across 16 domains. The current content statuses total 42 `aws-verified`, 49 `locally-tested` and 76 `draft`; three pages use `draft: true` and are excluded from the production build. Status is editorial/technical trust metadata; `draft: true` controls visibility.

The current graph scan found zero duplicate competency IDs, missing prerequisite IDs, prerequisite cycles, or lessons without competency references. `npm run check:content` reported zero errors and zero stale pages. Existing integrity tests cover those graph checks. They do not comprehensively validate explicit learning-path definitions, assessment references, competency-to-lab relationships, or incident learning objectives.

## 3. Existing implementation map

### Knowledge

- Canonical Markdown/MDX pages live under `content/docs/`; typed content schemas are in `apps/website/src/content.config.ts`.
- Competencies live in `content/competencies/*.yaml`. Each has an ID, title, outcome, domain, level, roles and prerequisite references.
- Pages already reference competencies through `atlas.competencies`; lesson references are resolved into the competency view.
- Optional competency fields `related_lessons`, `related_paths`, `related_labs` and `assessment_criteria` exist. They are populated on 31 beginner/Docker/Kubernetes competencies; `related_labs` is empty across the graph. Page references can serve as the canonical reverse relationship, so maintaining both may duplicate data.
- Lab metadata already captures tier, duration, costs, permissions, resources, prerequisites and cleanup. Lab prerequisites are prose, and lab-to-competency links are not required uniformly.
- Incidents already require evidence source, services and symptoms, but the schema does not require learning objectives or competency links.

### Learning

- `apps/website/src/pages/paths.astro` derives seven role paths from competency role tags and `requires`, and provides eight service roadmaps. These are useful recommendations, not explicit curated course definitions with step-level rationale and completion criteria.
- There is no learner placement/onboarding model or standalone assessment entity. Competency `assessment_criteria` are written criteria, not executed assessments.
- `apps/website/src/progress.ts` stores four learner-selected competency states in localStorage and supports export/import. “Demonstrated” is self-assessed; there is no evidence record or independently validated result.

### Engineering

- Labs and incidents are real first-class content types, and the incident investigation component supports progressive evidence and an answer choice.
- No project content type or shared project assessment model exists. The existing lab/page competency relationships are not enforced as a complete contract.
- The current static-first architecture can support local auto-graded checks and downloadable evidence without a required account or database.

## 4. Validation results

The full `npm run check` passed when run outside the restricted sandbox:

- Content checks: 0 errors, 0 stale pages.
- Website unit tests: 229 passed, 0 failed.
- Production build: 169 pages. Existing warnings remain for the empty `i18n` collection and `/404` route collision.
- Internal links: 0 broken.
- Built-site tests: 35 passed, 0 failed.
- Sandbox broker tests: 19 passed; CloudFormation `cfn-lint` passed.

Inside the sandbox, the integrity regression tests that spawn a Node child process fail because the child launch returns `EPERM`. Their direct content-check reproductions work; the full suite passes outside the sandbox. This is an execution-environment limitation, not a reason to weaken tests. Python cleanup tests were not run because `pytest` is unavailable locally. No AWS resources or live labs were run. No browser-based accessibility audit was run.

## 5. AWS-first product boundary

The first journey should teach only the Linux, networking, developer and AWS fundamentals needed to build and operate an AWS container workload. Docker is taught as the ECR image-production skill. Kubernetes stays independent of EKS, but its depth is limited to what prepares learners to deploy and operate on EKS. Broader Linux, general Kubernetes, certification, and unrelated cloud curricula remain out of scope unless they directly improve AWS container engineering.

## 6. Proposed cross-layer contract

Reuse the current IDs and keep all data static and repository-backed:

1. **Competency is the skill identity.** Keep `id`, `outcome` and `requires` as the canonical skill and prerequisite graph.
2. **A content page points to competencies.** Keep `atlas.competencies` as the canonical page-to-skill link. Derive lessons/labs/incidents for a competency from page metadata instead of maintaining duplicate `related_lessons` or `related_labs` lists.
3. **Add explicit curated path definitions.** Store path metadata in a small YAML collection, with path ID, AWS workload goal, audience, ordered milestones, and steps. Each step references an existing page ID, states why it is needed and what success looks like. Derive step competencies from the referenced page. Validate that all page IDs exist and required competencies precede dependent steps. Preserve generated role paths as discovery aids.
4. **Reuse practice pages for assessments.** Add a typed `assessment` block to selected `practice` pages rather than introducing another content type initially. It references competencies through `atlas.competencies` and declares assessment mode, task/question, expected result, pass criteria, feedback and remediation links. Auto-graded checks must be marked separately from manual rubrics.
5. **Connect engineering artifacts through the same competency IDs.** Require meaningful competency links for published labs and incidents; add explicit incident investigation objectives. Represent the first project as an integrated lab sequence, avoiding a new project entity until the model proves insufficient.
6. **Keep progress local and separate activity from evidence.** Extend versioned localStorage/export data with activity progress and evidence state. Distinguish self-assessment, submitted evidence, and deterministic validation. A page view or learner checkbox never creates a validated result. No backend or mandatory login is proposed.
7. **Enforce the contract in checks.** Validate unique IDs, page/path/activity references, prerequisite cycles and order, required published-artifact links, assessment rubric shape, and graph-connected lessons/labs/incidents. Errors name file and entity. Allow optional relationships where the activity genuinely needs none.

This adds one explicit path data collection and a small assessment metadata block, but it does not replace the current content system, competency graph, static deployment or local progress storage. Because it adds new typed path and assessment structures, implement it only after approval.

## 7. Proposed first vertical slice: zero to a first ECS service

Build one AWS-focused, complete beginner route using canonical content:

1. **Prepare:** command line, files/permissions, process and environment basics; IP/DNS/TCP/HTTP; application process/configuration; Git basics; AWS account/Region, IAM roles, CLI identity, VPC routes/security groups and cost controls.
2. **Build locally:** build and tag a Docker image, run and inspect it, configure health/logs, and diagnose a deliberately broken container. Provide local cleanup and expected output.
3. **Publish:** create/use ECR, authenticate, push an immutable/tagged image, inspect its digest and scan status.
4. **Deploy:** define ECS task and roles, deploy a Fargate service in a VPC, expose it through a load balancer, and verify health.
5. **Operate:** inspect logs and service events, diagnose one failed deployment or unhealthy target, ship a corrected image and roll back safely, then clean up and review cost.
6. **Assess:** short checks after each milestone plus a practical acceptance rubric. Only deterministic checks can show auto-validated; cloud actions without machine-verifiable evidence remain learner-submitted/manual.

Each step links to canonical lessons, existing competency IDs and an existing or new lab/practice page. A learner completes the route only after the deployment, troubleshooting, release and cleanup criteria are satisfied. EKS follows after the independent Kubernetes prerequisites.

## 8. Work sequence and approval point

1. Resolve the sandbox-only test execution issue in the test harness or CI invocation without weakening assertions; document the two existing build warnings.
2. Add the minimal path/assessment schemas and cross-layer integrity checks, with migration compatibility for existing content.
3. Encode the ECS beginner route using existing lessons, labs and competencies; identify only specific missing activities.
4. Add evidence-aware local progress and truthful result labels for that route.
5. Expand ECS and then EKS paths after the vertical slice passes content, unit, build, link and built-site checks.

**Approval requested before implementation:** approve the proposed YAML learning-path collection, assessment metadata on existing practice pages, derived competency-to-content links, and local-only activity/evidence progress model. No schema or application changes have been made in this milestone.
