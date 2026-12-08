# Container Atlas architecture review

**Reviewed revision:** `bfc9099` on PR #49, 7 December 2026. Local uncommitted changes are excluded from the baseline assessment.

## Current architecture

### Application and content

`apps/website` is an Astro/Starlight static site. Content pages are Markdown/MDX in `content/docs/`, with typed schemas in `apps/website/src/content.config.ts`. Competency definitions are separate YAML files under `content/competencies/` and loaded by `apps/website/src/loaders/competencies.ts`. The root `package.json` exposes a combined content check, unit test, build, internal-link check and built-site test.

The architecture keeps technical explanations in canonical lesson pages and uses page frontmatter to reference competency IDs. The page renderer can show prerequisites and related learning links. Competency nodes support prerequisite IDs, role/service metadata and, for a subset, related lessons, paths, labs and assessment criteria.

### Knowledge, Learning and Engineering today

| Layer | Current representation | Current limitation |
|---|---|---|
| Knowledge | Markdown/MDX docs, typed content metadata, competency YAML | Content quality/status varies; topic coverage sometimes grouped; no universal review/deprecation or version matrix. |
| Learning | Role paths, service roadmaps, competency map, localStorage progress | Paths are generated rather than curated course definitions; no onboarding or implemented assessment model. |
| Engineering | Lab pages and downloadable archives, incidents, optional hosted sandbox | Lab links are not comprehensively linked from competency nodes; local beginner labs and cross-layer acceptance evidence are sparse. |

The product-layer split is visible in navigation and documentation, but integration currently relies on some combination of content links, competency IDs and manually maintained overview sequences. It is not yet a complete graph of lesson → path → assessment → lab/project/incident.

## Relationship integrity and model limits

### What is enforced

- Content schemas validate frontmatter shape and status-dependent fields.
- The competency loader and tests check duplicate IDs, missing prerequisite references, self-dependencies/cycles, page references and connected lesson content.
- PR #49 adds targeted checks for the 27-lesson beginner milestone’s competency metadata and criteria.
- Lab content validation requires cost and cleanup fields for AWS resources and discourages unsupported availability claims.

### What is not enforced portfolio-wide

- Every competency having an explicit learning outcome and observable assessment criterion.
- Every competency linking to at least one canonical lesson and appropriate learning path.
- Every lab/project/incident linking back to competency IDs with measurable acceptance criteria.
- Every path being ordered, prerequisite-valid, assessed and completable.
- Existence and validity of all `related_labs`/`related_paths` relations across the whole graph.
- The difference between visibility (`draft: true`) and editorial status (`atlas.status: draft`) being hard to misunderstand.
- Evidence that a learner’s “Demonstrated” progress state came from a submitted or evaluated artifact.

The new competency schema fields are optional, which is appropriate for migration, but the roadmap should introduce completeness rules by publication status or competency domain rather than leaving the graph permanently mixed.

## Progress and privacy

`apps/website/src/progress.ts` stores learner state in browser `localStorage` and supports export/import. This preserves public reading and avoids collecting learner data for ordinary use. It does not provide cross-device sync, assessment history or evaluator evidence. This is a valid static-first tradeoff, not a reason by itself to add an account backend. Keep progress vocabulary honest and make export/import recovery clear.

The optional sandbox is a separate architectural boundary. ADR `docs/adr/0004-hosted-sandbox.md` describes GitHub authentication and AWS resource management; this capability has different privacy, identity, operational security, budget and incident-response requirements than static documentation. Keep its data and failure domains isolated from the knowledge site.

## Navigation, search and discoverability

Starlight supplies document search and sidebar navigation. `paths.astro`, `roadmap.astro`, `labs.astro`, `pricing.astro` and the service chooser create product-specific entry points. The site has foundations, Docker and Kubernetes overviews, but there is no onboarding questionnaire. Universal filtering by service, level, status and artifact type is not established for the full knowledge catalog. A future path model should improve discovery without replacing useful reference navigation.

## Keep, extend, and avoid

### Keep

- Astro/Starlight and static deployment for public content.
- Canonical lesson pages, competency YAML and local-first progress.
- Existing lab safety metadata and independent sandbox boundary.
- Generated reference views where they reduce duplicated content.

### Extend

1. Add explicit, versioned path definitions that reference competency IDs and canonical content IDs.
2. Add an assessment model (question/scenario/task, expected result, rationale, criteria, attempt/result semantics) without confusing authored rubric with executed assessment.
3. Add artifact competency references and validation for labs, incidents and projects.
4. Extend integrity checks to validate cross-layer links, path order, all prerequisites, duplicate IDs, unreachable nodes and orphan artifacts.
5. Add editorial publication gates and a precise status vocabulary. Separate “visible draft for preview” from “not technically verified” in schema and interface.
6. Add automated accessibility and browser viewport checks to CI where feasible; retain manual review for diagrams and complex exercises.

### Avoid

- A database/login requirement for reading.
- Copying the same technical explanation into path, lab and incident pages.
- Automatically awarding demonstrated competency from page views or unchecked boxes.
- Treating generated role recommendations as a complete course without acceptance criteria.
- Extending sandbox privilege to unrelated site services.

## Risks and dependencies

| Risk | Impact | Mitigation |
|---|---|---|
| PR #49 reports conflicting mergeability | Curriculum work cannot be safely treated as merged baseline | Resolve conflict and rerun CI before integration. |
| Draft status is confused with hidden publication | Learners may treat unreviewed material as authoritative | Publish policy, visible status language and schema test. |
| Paths and competency relationships are weakly enforced | Learners can hit gaps or dead ends | Explicit path model and graph integrity checks. |
| Assessment criteria are metadata only | Competence is implied without evidence | Build separate assessment artifacts and observable rubric results. |
| AWS labs incur continuing cost | Learners may incur charges after completion | Preserve cost estimates, permissions, budget controls, cleanup tests and residual-cost warnings. |
| Optional hosted sandbox handles identity and AWS resources | Privacy/security/availability burden | Keep separate, review threat model, retention and operational controls. |
| Vendor and Kubernetes features evolve | Stale commands or service claims | Version-aware review dates, official links and scheduled validation. |
