# Container Atlas three-layer architecture

## Current architecture

The public site is a static Astro + Starlight build. Content lives outside the application in Markdown/MDX and competency YAML. Astro loads docs and competency entries; pages derive paths, roadmaps, service guidance, lab indexes, incident indexes, pricing and search output from this data. Client-side progress is held in localStorage. No learner account is required. The hosted lab broker is a separate Cloudflare Worker and D1 database; it is not in the public documentation request path and must not assume learner AWS roles.

## Product layers

### 1. Knowledge Layer

**Responsibility:** authoritative, sourced and reviewed technical concepts, lessons, practices, references and technical examples.

**Canonical data:** `content/docs/<domain>/` plus competency definitions in `content/competencies/`. Each page has a stable route and metadata for type, level, status, review date, competencies, references, limitations and (when applicable) environment and tested versions. Knowledge pages should not embed unique copies of quiz or lab explanations; those experiences link to the canonical page.

### 2. Learning Layer

**Responsibility:** tell each learner what to learn next, in what order, and how to assess understanding.

**Canonical data:** learning path definitions referencing competency IDs, lesson IDs, assessment IDs, lab IDs and capstone IDs. Prerequisites remain competency edges, with path order generated from the graph. Initial placement answers can be stored in the browser; no server-side profile is needed. Assessment attempts and progress remain client-side and exportable.

### 3. Engineering Layer

**Responsibility:** provide repeatable hands-on labs, project briefs, incident investigations and deliberately broken scenarios with verifiable success criteria and safe cleanup.

**Canonical data:** lab and incident pages in `content/docs/`, runnable files under `labs/` and `evidence/`, and rubric metadata keyed to the same competency IDs. AWS labs must keep cost, permissions, resource inventory and cleanup verification visible. Local simulations should be preferred where they teach the same skill without a cloud charge.

## Relationships

```mermaid
flowchart LR
  K[Knowledge pages] --> C[Competency graph]
  C --> P[Learning path]
  C --> A[Assessment]
  C --> L[Lab / project]
  C --> I[Incident scenario]
  A -->|feedback and evidence criteria| P
  L -->|practise / demonstrate| P
  I -->|diagnose / explain| P
  P -->|next step links| K
```

Knowledge pages and competency IDs are canonical. A path references existing content; a lab references the competencies it exercises; an assessment evaluates an outcome; an incident links to the same lesson and remediation. This avoids parallel topic explanations and keeps relationship checks machine-verifiable.

## Suggested content models

### Knowledge page

Continue `atlas` metadata and add optional fields only when the current schema needs them:

```yaml
atlas:
  type: lesson
  level: beginner
  status: reviewed
  last_reviewed: 2026-12-07
  competencies: [foundations.networking.dns]
  prerequisites: [foundations.linux.cli]
  references: [{ title: Official reference, url: https://example.invalid/ }]
  tested_with: []
  known_limitations: []
```

The example URL is illustrative only; real published content must cite a real primary source. Avoid requiring fields that have no honest value for conceptual content.

### Learning path

Store a versioned path definition outside rendered components, e.g. `content/paths/*.yaml`, with stable `id`, title, audience, entry criteria, objectives, estimated duration range, ordered module IDs, assessment IDs, milestone criteria and next-path IDs. Path definitions must reference existing IDs and pass ordering/duplicate checks. Role-generated views can remain available as a reference view.

### Assessment

Define assessment content in a typed YAML/MDX model keyed to competencies: prompt, response type, choices or exercise brief, correct response/evaluation criteria, explanation for each choice, source references, retry policy and completion evidence. Avoid saving free-form sensitive content or requiring a hosted account. Scenario grading must distinguish automated correctness from learner-submitted evidence.

### Progress and evidence

Keep the current four progress states and export format, adding versioned optional assessment records only after a clear data design. A `demonstrated` claim should remain learner-authored unless an exercise produces explicit verifiable evidence. A page open cannot advance progress. If importing stale progress, preserve currently known competency IDs and provide a clear result.

## Navigation and page relationships

- **Learn:** foundations, technology domains, glossary and command reference.
- **Learning paths:** beginner entry, skill/role paths, milestones and assessment.
- **Build:** labs, projects, capstones and local alternatives.
- **Diagnose:** incidents and failure simulations.
- **Decide:** service chooser, architecture guides and cost model.
- **Reference:** knowledge search, AWS/Kubernetes topics, practices and troubleshooting.
- **Contribute:** roadmap, content standards, lab safety and contribution guides.

Every page should expose adjacent items from metadata: prerequisite lessons, related competency, relevant path module, labs, incidents, further reading and status. Reuse a shared relationship component rather than re-encoding relationships in prose only.

## Reusable components and boundaries

- Extend existing `ServicePages`, `IncidentTables`, `IncidentInvestigation`, lab metadata display and competency coverage rather than replacing them.
- Keep static page generation and Pagefind search as defaults.
- Keep content validation in scripts/tests and schema validation in `content.config.ts`.
- Put interactive behavior in small client-side Astro scripts/modules, with no mandatory accounts.
- Keep `apps/sandbox-broker` as a separate deployment and preserve ADR 0002 security boundary.
- Add accessible HTML semantics, keyboard interactions, visible status and reduced-motion-safe behavior to every interactive component.

## Access control and integrations

Public knowledge remains readable without authentication. Browser progress and assessment results are local and optional. AWS verification commands run from a learner-owned terminal or sandbox session. No feature may silently create AWS resources or send credentials to Container Atlas. Any hosted assessment or persistent identity would require a new ADR, a learner need, privacy analysis, security review and cost ownership.
