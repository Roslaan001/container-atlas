# Container Atlas platform evolution audit

**Audit date:** 13 December 2026

**Repository:** branch `fix/aws-lab-validation`, revision `40a0392`

**Worktree:** clean before this audit
**Scope:** current repository, production endpoint availability, architecture, content graph, learning and engineering workflows, security boundaries, and automated checks.

## Executive summary

Container Atlas is a static-first Astro/Starlight engineering reference with a substantial AWS container knowledge base. It already has a 141-node competency graph, generated role paths, one curated AWS-container path, local progress storage with import/export, 13 published labs, 17 incident investigations, two self-assessed practice prompts, content trust metadata, a service chooser, pricing tools, and a separate hosted AWS sandbox broker.

It is not yet an evidence-based academy. “Demonstrated” is currently a learner-selected progress state. Assessment prompts are authored criteria displayed for self-review, not evaluated submissions. Progress has no attempt history, evidence records, review workflow, or distinction between self-reported and independently checked results. Competencies link to lessons and engineering pages through page metadata, while the older competency-level `related_labs` arrays are empty. There is no Forge scenario runtime or capstone model.

The current architecture can support a credible first step without a database: make self-reported progress unmistakable, then add versioned local assessment attempts and deterministic checks that report their narrow scope. Practical verification of cloud state must remain learner-side (CLI/CloudShell); the accepted architecture explicitly forbids the hosted site from assuming learner AWS credentials.

## 1. Current architecture

| Layer | Current implementation |
|---|---|
| Website | Astro 7 and Starlight, statically built in `apps/website`, hosted as Cloudflare Worker static assets. |
| Content | Markdown/MDX in `content/docs`; typed schemas and publication rules in `apps/website/src/content.config.ts`. |
| Competencies | 141 YAML entries across 16 domains in `content/competencies`; IDs and prerequisite references form the competency graph. |
| Learning | Role paths and service roadmaps are generated from competency/content metadata. One curated YAML path exists in `content/learning-paths/aws-container-foundations.yaml`. |
| Engineering work | Lab and incident content, downloads, cost/permission/cleanup metadata, progressive incident investigations; two practice pages carry typed self-assessment prompts. |
| Progress | Four learner-selected states in browser `localStorage`, export/import, and cross-tab updates in `apps/website/src/progress.ts`. No account or server-side learner record. |
| Sandbox | Separate Cloudflare Worker in `apps/sandbox-broker`, GitHub OAuth, D1 session leases, short-lived AWS sessions and cleanup controls. This broker is not the public website backend. |
| Delivery | GitHub Actions runs content checks, website tests, static build, links and built-site tests; deploy workflow publishes only after checks. Separate sandbox CI runs broker and infrastructure checks. |

The production endpoint returned HTTP 200 and Cloudflare served it. The browser automation surface was unavailable, and a subsequent HTML fetch failed at the network layer, so this audit confirms availability but does not claim a visual, responsive, keyboard, or accessibility review of the deployed UI.

## 2. Verified feature inventory

Counts below were read from the current checkout, not inferred from older audit documents:

- 170 Markdown/MDX pages under `content/docs`.
- 141 competencies across 16 domains.
- One curated learning path; generated role paths remain separate discovery views.
- 13 published lab pages and 17 incident pages.
- Two typed assessment blocks, both `evaluation: self-assessed`.
- Zero competency YAML entries with nonempty `related_labs`; content pages instead carry canonical competency references.
- Four local progress states (`not-started`, `learning`, `practised`, `demonstrated`); the last state is not machine-verified.
- Search, service selection, cost estimation, browser-local progress, progress import/export, content freshness checks, link checks, and download archives are implemented.
- The separate sandbox has authentication, quotas, lease tracking and cleanup controls; it must remain isolated from public learner progress and must not be treated as a general execution backend.

## 3. Feature status and confirmed gaps

| Capability | Status | Evidence / gap |
|---|---|---|
| Knowledge base and trust labels | Implemented, with uneven depth | Typed content status, review dates, evidence source, references and verified-by metadata exist. Static checks do not independently validate technical correctness or prove AWS execution. |
| Competency graph | Implemented | IDs, outcomes, prerequisites, 16 domains, lesson references and graph tests exist. Cross-layer relationships are partial; competency `related_labs` metadata is empty and should not be duplicated if page metadata remains canonical. |
| Learning paths | Partial | One explicit curated path plus generated role/service views. No complete set of role-specific, multi-level curated routes. |
| Progress | Implemented, self-reported | LocalStorage and portable backup preserve existing states. “Demonstrated” is not evidence-backed and must not be represented as verified. |
| Assessments | Partial | Two structured prompts and criteria render on practice pages. There is no question engine, scoring, attempt history, assessment version record, feedback model, or practical evaluator. |
| Labs | Implemented, AWS-heavy | Safety schema captures duration, costs, permissions, resources and cleanup. Local Docker/Kubernetes progression and systematic competency-to-lab links are missing. No lab is launched automatically. |
| Incident investigations | Implemented, bounded interaction | Evidence reveals and a choice can be interacted with; no general unfamiliar-scenario environment, persisted evidence, multi-path evaluation, or resettable scenario runtime. |
| Capstones / Forge | Missing | No capstone entity or scenario simulation runtime. Begin with deterministic local exercises and schema-backed static scenarios. |
| Community workflow | Partial | Contribution guidance, templates and contributor credits exist. No structured lab/incident submission review workflow or public learner portfolio. |
| Authentication | Not present on public site | Reading and progress do not require an account. GitHub OAuth exists only in the isolated sandbox broker. |
| Responsive/accessibility verification | Unverified in this audit | Existing styles and site tests exist; no live browser, keyboard, screen-reader, or viewport evaluation was possible. |

## 4. Existing data model assessment

The current schema is a sound base and should be extended additively:

- Competency YAML already stores `id`, `outcome`, domain, level, roles and `requires`, with optional lesson/path/lab/criteria fields.
- Document frontmatter `atlas.competencies` is the canonical content-to-competency link. Derive associated lessons, labs, practices and incidents from it; avoid maintaining parallel lists unless a real use case requires them.
- Curated path YAML already has audience, objective, domain scope, prerequisites, ordered milestones, page references and success criteria.
- Practice assessment metadata supports `knowledge-check`, `scenario`, and `practical` modes, but currently records only objective, task, acceptance criteria, evidence kind and a self-assessed evaluation label.
- Progress storage uses `atlas.progress.v1` with one state per competency. Any additional activity/attempt record must migrate compatibly and retain v1 exports/imports.
- No learner evidence model exists. If added locally, define private-by-default records, size/type limits, redaction guidance, versioned assessment IDs, attempt timestamps, result scope, and explicit deletion/export. Do not upload evidence or make profiles public by default.

## 5. Security and privacy assessment

- Public site is static; user progress and any future attempts should remain local unless a separate approved architecture changes that boundary.
- Browser localStorage is user-controlled and editable. A local score is a useful practice signal, not a secure credential or external proof of skill.
- Never store credentials, tokens, private repository contents, or sensitive infrastructure data in progress records or assessment submissions.
- Practical AWS verification should run on the learner's machine or CloudShell with documented read-only checks where possible. Do not send credentials to the site or have the site assume cross-account roles.
- Keep the hosted sandbox broker's OAuth, AWS credentials, D1 leases, quota controls, and cleanup isolated. It is not authorized for arbitrary code execution or general learner labs.
- Static assessment answer material can be inspected by a motivated user. Therefore it cannot be marketed as a secure exam; practical and scenario tasks should assess explanation and evidence rather than hidden answer keys alone.
- No arbitrary user code execution, uploads, public evidence hosting, or automatic AWS resource provisioning should be introduced in this phase.

## 6. Technical quality and test baseline

`npm run check` passed on this checkout:

- Content validation: 0 errors, 0 stale pages.
- Website unit tests: 237 passed.
- Static build: passed; it reports existing empty `i18n` collection and `/404` route collision warnings.
- Internal links: passed with no reported broken links.
- Built-site tests: 37 passed.

The sandbox broker test suite passed 19/19. These checks do not prove AWS lab execution, accessibility conformance, or deployed visual behavior. The CI workflow also includes cleanup Python tests and CloudFormation lint; those were not rerun during this audit.

## 7. Proposed additive model changes

| Model | Proposed fields | Compatibility / boundary |
|---|---|---|
| Assessment definition | Stable ID/version, mode, difficulty, prerequisites, competency IDs, task/question material, scoring rubric, pass threshold, feedback/remediation, evidence requirements. | Reuse existing practice content first; add a separate collection only when real structured questions require it. Keep authored rubric separate from a learner result. |
| Attempt result | Assessment ID/version, attempt time, answers or evidence references, score, evaluated criteria, feedback, evaluation method and result scope. | Store locally in a new versioned key; migrate existing competency-state map without changing IDs. Local results remain editable and are not externally verified. |
| Competency evidence | Evidence type, safe reference/summary, linked activity and criterion, self-reported vs machine-checked vs human-reviewed provenance. | No upload or public sharing in first phase. Never label local self-report or local score as independent verification. |
| Activity relationships | Derive competency links from canonical `atlas.competencies`; validate published path/lab/incident links and assessment references. | Preserve old `related_*` fields during migration; do not erase authored progress or create duplicate competency IDs. |

## 8. Dependencies and implementation order

1. Clarify self-reported progress language while preserving the four stored states and v1 import/export.
2. Add a versioned local attempt store and one bounded knowledge assessment with randomized question ordering and feedback. It must affect assessment history only, not practical competency verification.
3. Define practical assessment contracts and evidence handling; start with local files/configuration and read-only validators, never hosted code execution.
4. Add competency-to-activity graph checks using document frontmatter as canonical links; do not require every competency to have a lab before content coverage exists.
5. Build one local Docker exercise and one integrated capstone/scenario using existing lessons and competency IDs.
6. Expand curated paths only after their steps have actual content and activities. Defer Forge orchestration, public portfolios, accounts, and cloud sandbox expansion.
7. Automate suitable syntax/static checks for technical samples and keep static success distinct from local execution, AWS execution, and human review.

## 9. Prioritized roadmap and complexity

| Priority | Work | Complexity | Key trade-off / risk |
|---|---|---|---|
| P0 | Self-reported vs independently checked progress labels; preserve old data | Small | Labels alone are not an assessment system; keep that limit explicit. |
| P0 | Versioned assessment attempts and feedback for a narrow knowledge check | Medium | Client data is inspectable/editable; label as learning feedback, not certification. |
| P0/P1 | Practical evidence contract and a local validator for a real exercise | Medium | Local validation cannot prove AWS deployment or identity of the submitter. |
| P1 | Connect a local Docker exercise and one capstone to existing competencies | Medium/Large | Require reproducibility, reset/cleanup and version context before publication. |
| P1 | Expand curated ECS/EKS pathways and cross-layer graph validation | Large | Authoring/review load; avoid duplicating explanations and current role paths. |
| P1 | Static deterministic Forge scenarios | Large | Do not build arbitrary execution or cloud orchestration before validating the exercise experience. |
| P1 | Technical sample validation and stale dependency tracking | Medium/Large | Static linters establish syntax/policy signals, not technical truth or provider behavior. |
| P2 | Community review workflow and optional portfolio | Large | Public evidence introduces privacy, moderation, retention and abuse concerns; requires explicit sharing controls. |

## 10. Risks and trade-offs

- The static-first architecture preserves low cost and privacy but cannot securely attest learner identity or prevent local result tampering.
- The isolated sandbox broker is a cloud cost and security boundary; widening it into a general lab service would materially change the threat model and operating burden.
- Publishing more content before connecting it to ordered practice can inflate breadth without improving demonstrated capability.
- The existing 141 competencies are numerous enough; curriculum work should fill verified gaps and reuse IDs rather than proliferate near-duplicates.
- AWS content and pricing drift quickly. Existing stale-page checks help prioritize review but do not establish a page's correctness.
- Deployment URL availability was confirmed, but live UI and accessibility checks remain outstanding because browser access was unavailable.

## Audit conclusion

Keep Astro/Starlight, Markdown/MDX, YAML competencies, static hosting, browser-local progress, and the optional isolated sandbox. The next product work should close the credibility gap between learner-declared progress and demonstrated capability through clearly labelled self-report, versioned assessments, and evidence-aware practical activities. Avoid accounts, a database, public evidence uploads, and arbitrary execution until a specific learning outcome requires them and their security/operational costs are justified.
