# 0005: Curated learning paths and typed assessments

- **Status:** Accepted
- **Date:** 2026-12-07

## Context

The competency graph provides useful role-oriented views, but a role filter does not explain a deliberate beginner sequence or why each activity is included. Lessons, labs, and incidents also need to connect to competencies without repeating relationship lists in several places. Practice pages need a machine-checked way to describe what a learner is being asked to do and what kind of evaluation is available.

## Decision

- Keep competency IDs in `content/competencies/*.yaml` as the canonical skill identities. Keep `atlas.competencies` as the canonical page-to-competency relationship.
- Keep generated role paths. Add small, repository-backed YAML entries in `content/learning-paths/` for manually curated sequences. A path references canonical docs pages; its competency coverage is derived from those pages.
- A path declares the competency domains it intends to cover. Shared lessons may teach competencies from other domains; those competencies are not automatically claimed as outcomes of this path.
- Each path step states why the activity belongs and lists observable success criteria. Competency prerequisites must be declared as path entry prerequisites or appear in the same or an earlier step.
- Derive related lessons, practices, labs, incidents, and curated paths from their canonical page metadata rather than using competency-level duplicate page lists as the rendered source.
- Allow existing practice pages to provide a typed `atlas.assessment` block. In this milestone, assessments are self-assessed only; automated validation and human review remain unavailable until those workflows are implemented.
- Keep publication visibility (`draft`), editorial status (`atlas.status`), and learner completion/evidence as separate concepts. A page view or self-assessment does not verify AWS execution or independently establish competence.
- Keep paths and assessments in the static repository. No account, backend, or new dependency is required.

## Consequences

- Astro collection references and integrity tests catch missing page and competency links before publication.
- Curated paths can be reviewed as content, while the existing generated role routes continue to grow with competencies.
- The initial path schema supports objectives and evidence criteria, not a secure examination engine. Progress/evidence state transitions remain a separate implementation milestone.
- The first ECS route now points to a standard-service lab that joins the learner's ECR image, explicit task definition, IAM roles, Fargate service, load balancer, update/rollback, and cleanup. Its deployment flow was executed in `eu-west-2` with Finch-built images, and the stack and ECR repository were removed. The setup/cleanup helper scripts were not run as single scripts, and the cost estimate remains unverified. The separately verified Express Mode lab remains a comparison exercise and does not substitute for this standard-service deployment.
- Older competency fields such as `related_lessons` remain for compatibility during migration, but page rendering derives relationships from `atlas.competencies` and the curated path collection.
