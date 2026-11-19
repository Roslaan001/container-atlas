# 0003: Competencies are the core data model

- **Status:** Accepted
- **Date:** 2026-11-19

## Context

The roadmap, role-based views, learning paths, incidents and labs all need to describe *what a learner can do*. If each feature keeps its own list, the lists drift apart and role views turn into duplicated curricula.

## Decision

- A **competency** is an observable outcome ("Diagnose an OOMKilled pod from pod status, events and metrics"), defined once in `content/competencies/*.yaml` with a dotted id, a level, the roles it applies to, and the competencies it builds on.
- Every page declares the competencies it teaches or exercises in its `atlas.competencies` frontmatter.
- The **roadmap** is generated from this graph. **Role views** filter it. **Gaps**, meaning competencies with no content, are shown openly and invite contributions.
- All content lives in the top-level `content/` directory, outside the website app, so contributors writing content never touch application code.

## Consequences

- Adding a competency is a YAML change; adding content that covers it is a Markdown change.
- `scripts/check-content.mjs` fails CI on unknown competency ids, because Astro only logs them.
- Competency ids are public URLs (`/roadmap/#ecs.diagnose.stopped-task`). Renaming one breaks links, so choose ids carefully.
