# Container Atlas repository and product audit

**Audit date:** 2026-12-07
**Scope:** repository inspection, local content and application code, and the supplied live URL.
**Live-site check:** attempted with the available web and browser tools; both reported the host inaccessible. Live rendering and live route behavior are therefore unverified.

## Executive summary

Container Atlas is already a substantial, static-first AWS container engineering field guide. It is built with Astro and Starlight, publishes Markdown/MDX from the top-level `content/` tree, and derives role paths, service roadmaps, labs, incidents, progress, pricing and service selection from structured content. It has an unusually clear content trust model and real cleanup controls for AWS labs. The product does not need a rebuild.

At audit time, before the first implementation slice, the repository contained 134 Markdown/MDX content files, 110 competency records across 14 YAML files, 14 published lab pages, 17 incident pages, and 12 lab project directories. The content metadata reported 45 draft, 49 locally tested and 40 AWS verified pages. This is a repository snapshot, not a count of verified technical claims.

The largest product gap is curriculum breadth and beginner sequencing: Linux, shell, networking, Git, Kubernetes independently of EKS, and general AWS fundamentals are thin or absent. Structured assessments and a beginner placement flow are also absent. Existing progress is honest self-assessment, not evidence-backed automated competency verification.

## What is present and how it works

| Area | Current implementation | Audit finding |
|---|---|---|
| Web application | Astro 7 + Starlight, static output, Cloudflare Workers static assets (`apps/website/`) | Simple deployment and no web application backend. Site URL configured in Astro and Wrangler. |
| Content | 134 Markdown/MDX pages in `content/docs/`; content separated from UI code | Strong contributor boundary and shared source of truth. |
| Competency model | 110 observable outcomes at the audit baseline; 113 after the first milestone. Roles, levels and prerequisite edges live in `content/competencies/*.yaml`. | Roadmap and paths derive from graph; published content coverage is not complete. |
| Navigation | Starlight sidebar grouped into Start here, Services, Topics, Library and About | Existing paths, roadmap, service chooser, labs, incident library, practices and pricing routes. |
| Learning paths | Seven role-based paths and eight service roadmaps generated from competencies and lessons | No “complete beginner” onboarding questionnaire, learning pace, duration or formal course completion model. |
| Progress | Four states stored in browser `localStorage`; export/import backup; cross-tab updates | Reading alone does not mark progress. It is self-reported and does not sync across devices absent export/import. |
| Assessments | Interactive incident investigation component with staged evidence/hints and a resolution choice | No general knowledge quizzes, scored module assessments or rubric-based capstone assessment. Incident choice is not a substitute for broad assessment. |
| Engineering | 14 published lab pages with metadata; 12 lab folders; AWS cleanup and verification patterns; local and hosted sandbox tiers exist in schema | Substantial hands-on work, but local alternatives are not consistently available and catalog breadth is uneven. |
| Incident library | 17 incident pages and generated index tables, progressive hints and evidence metadata | A strong differentiator; scenario coverage is smaller than the requested ECS/EKS operational catalogue. |
| Decision support | Service chooser with deterministic rules and tests; cost estimator backed by dated pricing data | Useful existing products. Estimates need clear assumptions and freshness review; chooser scope is six service families, not every requested comparison. |
| Content quality | Frontmatter schema, review status, references, tested-with, limitations, competency links, lab safety rules | Strong structure. Checks enforce required metadata and key relationships, but cannot establish technical correctness by themselves. |
| Search | Starlight/Pagefind static search | Suitable for public docs; inspect/validate behavior on live site once available. No explicit glossary or dedicated command reference. |
| Community | README, CONTRIBUTING, CODE_OF_CONDUCT, SECURITY, issue templates, PR template, CI, freshness workflow, ADRs and the new repository roadmap | Good base. Release notes/versioning policy and technical reviewer ownership process remain open. |
| Backend | Separate Cloudflare Worker + D1 sandbox broker; sandbox infrastructure and cleanup code | This is an optional lab service, not a learner-account integration. ADR 0002 prohibits the service from accessing learner AWS accounts. |
| Tests and build | Content checks, website unit tests, Astro build, internal-link/fragment check and built-site tests in `npm run check` | Initial audit run: content checks passed; 225 tests passed and 2 failed because chooser expectations did not include new lab drafts. Final run after draft handling: all checks passed (219 unit tests, 32 built-site tests, zero broken internal links). |

## What is already working

- Static site structure, content loading and navigation are implemented.
- Lessons link to competencies; prerequisites produce topological ordering and role paths.
- Learners can record progress as learning, practised or demonstrated; page opens do not count as completion.
- Lab cards, incident indexes, and service chooser lab availability are generated from content metadata.
- Labs expose cost, runtime tier, prerequisites and cleanup information; AWS labs have schema-enforced cost/resource/permission/cleanup metadata.
- Incident investigations keep evidence and solutions behind staged interaction.
- Content checks validate metadata, competency references, overview links, image handling, contributor references and stale-review windows.
- Continuous integration runs content checks, tests, production build, internal links and built-site checks.
- Community contribution and code-of-conduct documents and GitHub templates exist.

## Incomplete or needing improvement

- The paths currently cover seven roles, not the requested ten learning tracks; they are generated role views rather than named, scoped courses with duration, assessment and completion criteria.
- Service roadmaps are present, but their stages mix learning, labs and production operations; they are not an alternative beginner curriculum.
- Progress is useful but relies on learner self-report; there is no evidence submission record, saved assessment attempt or criterion-based capstone rubric.
- Lessons have varied metadata depth; the schema does not yet require every applicable teaching element in the prompt (objectives, mistakes, troubleshooting, security/cost considerations, estimated duration and explicit next steps).
- The content trust model is stronger than average, but currently typed statuses are only `draft`, `reviewed`, `locally-tested`, `aws-verified`, and `needs-revalidation`; there is no first-class `deprecated` state or version matrix for all content.
- Labs are mostly cloud-focused and skew toward service-specific AWS work. Local Docker/Kind/Minikube alternatives and lab-specific cost, cleanup, cost-source and verified date are not uniformly discoverable in one catalog.
- The service chooser and cost estimator are implemented but do not compare every pair requested in the prompt.
- Accessibility and mobile styling have meaningful existing work, but no automated accessibility audit or live-device review was found in repository workflows.
- Contribution documents are substantive; a public repository roadmap now exists. Release-note/versioning conventions, named content maintenance ownership and an external technical reviewer lifecycle still need definition.

## Missing or substantially underrepresented

- Linux beginner curriculum remains incomplete: three new Draft pages cover basic shell use, processes/signals and permissions; package management, administration and shell scripting are still missing.
- General cloud/AWS foundations: service models, global infrastructure, IAM/STS, VPC building blocks and core AWS operational services as an ordered body of lessons.
- Broad networking prerequisites: addressing/subnetting, DNS, TCP/UDP, HTTP(S), TLS and certificates.
- Git/GitHub, YAML/JSON and basic application architecture as explicit prerequisite lessons.
- Docker teaching sequence beyond the existing container, image/layer/platform, Dockerfile optimization and diagnosis material; Compose, volumes, networking, runtime and OCI/containerd topics need coverage.
- Independent Kubernetes fundamentals curriculum and topic section before EKS; many Kubernetes objects appear through EKS-oriented pages but are not a complete Kubernetes course.
- Beginner onboarding with placement recommendations.
- Reusable quiz/scenario/command/YAML assessment system with explanatory feedback and persisted attempts.
- Competency assessments with verifiable evidence criteria and capstone rubrics.
- Glossary and dedicated searchable command reference.
- Several requested service guides and comparisons, including App Runner, Lightsail Containers, EKS Auto Mode versus managed node groups, Batch versus ECS, Lambda versus ECS and App Runner versus ECS.
- A maintained content review owner, deprecation process and compatibility/version matrix.

## Repository and implementation risks

1. **Live origin unavailable to audit tools.** Do not infer deployment outage solely from a blocked tool path; confirm independently when a suitable network route is available.
2. **Hosted sandbox creates operational obligations.** It is intentionally separate and has cost/abuse/isolation controls documented in ADR 0004. Any change to it must follow that boundary and must not execute AWS resources without authorization.
3. **Static-first constraints.** Authentication, remote progress synchronization or cloud-side automated grading would introduce persistent infrastructure and personal data. The existing ADRs favor browser-local progress and learner-run evidence; the roadmap keeps those defaults.
4. **Draft archive exposure, resolved.** Lab archives now build only for directories linked from published lab pages. The built-site regression suite checks that draft labs do not expose archives.
5. **Dependency advisories, resolved.** The initial npm audit found three high-severity advisories in the Wrangler → Miniflare → `ws` dependency chain. Compatible lockfile updates moved Wrangler to 4.171.1 and the affected dependencies to fixed versions; `npm audit fix` then reported zero vulnerabilities.

## Architecture summary

The current system is a static Astro/Starlight publisher over structured Markdown/MDX and YAML. The website build loads docs and competencies, then composes pages and client-side interactions. `apps/sandbox-broker/` is a separately deployed optional service. `labs/`, `evidence/` and `sandbox/` contain learner-run and operator-run engineering artifacts; they are not executed by the public static site.

See [the gap analysis](CONTAINER_ATLAS_GAP_ANALYSIS.md), [three-layer architecture](CONTAINER_ATLAS_ARCHITECTURE.md), [curriculum matrix](CONTAINER_ATLAS_CONTENT_MATRIX.md), [learning model](CONTAINER_ATLAS_LEARNING_MODEL.md), [lab catalogue](CONTAINER_ATLAS_LABS.md), [incident library plan](CONTAINER_ATLAS_INCIDENT_LIBRARY.md), and [roadmap](CONTAINER_ATLAS_ROADMAP.md).

## First implementation milestone

1. Reconcile the two stale lab catalog expectations with the published labs already in the working tree.
2. Add a structured beginner foundation sequence and explicit curriculum map without replacing or duplicating existing service content.
3. Keep the site static and reuse existing competency, progress, metadata and link-checking mechanisms.
4. Run the full repository check after the changes; report each executed check accurately.

## First milestone completed

- Added a Foundations overview and three Draft lessons: Linux command-line use, process signals and file permissions.
- Added three competency outcomes linked into the existing prerequisite graph and role paths.
- Ran the new shell examples locally in GNU Bash 5.3.15 on Linux 7.3.8. Content remains Draft pending independent review and runtime coverage on other environments.
- `npm run check` passed: content checks (0 errors, 0 stale pages), website unit tests (219/219), production build, internal links (0 broken), and built-site tests (32/32).
- Draft-only lab directories no longer receive public archive routes. The ECS and EKS service overviews identify the unverified lab drafts as planned work without linking to unpublished routes; the content check only requires section links for published pages.
- `npm audit fix` updated nine compatible packages in the lockfile; a subsequent `npm audit` reported zero vulnerabilities.
- Astro emitted existing warnings for the empty Starlight `i18n` collection and the `/404` route collision; the build completed successfully. The live website remained inaccessible to the available inspection tools.
- The implementation snapshot contains 113 competency records and 138 content Markdown/MDX files. The baseline counts above are intentionally retained as the pre-implementation audit snapshot.
