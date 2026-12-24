# Container Atlas platform integration audit

This is the implementation checklist for the learner journey, from finding a starting point to recording evidence. Keep work in the existing Astro/Starlight site and use the repo's YAML and MDX content. Preserve published routes, competency identifiers, browser keys, and the optional GitHub competency sync.

| Phase | Existing implementation and audit finding | Implementation checklist |
| --- | --- | --- |
| 1. Navigation and discovery | `apps/website/astro.config.mjs` groups the Starlight sidebar into seven tasks, but it is still the same broad tree across sections. `AtlasSiteHeader.astro` only exposes branding, search and theme. Forge has a separate catalogue search. `content/docs/index.mdx` has learner entry cards but combines ECS/EKS and assessment/portfolio. | Add task-level entry points in the shared header including Forge. Keep the collapsed article tree secondary. Give beginner, ECS, EKS, assessment and portfolio entry points their own destinations. Use Pagefind for published content, with type filters and addressable competency and Forge results. Show context on direct URLs. |
| 2. Learning integration | Competencies live in `content/competencies/`. `roadmap.astro` produces one large index with progress and legacy anchors. `paths.astro` includes local, curated, role and service routes. `MarkdownContent.astro` appends sources, prerequisites and up to eight documents based on shared competencies. Service overview MDX holds the staged curriculum; Beanstalk combines Break and Investigate and has six headings. | Add addressable competency details from the existing graph. Group canonical lessons, labs, investigations, practices, assessments and Forge by purpose. Link prerequisites and downstream outcomes and keep legacy anchors functional. Derive type availability separately from editorial and execution status. Align service stage presentation while retaining historical anchors. |
| 3. Practical experience | `pages/forge/index.astro` and `forge/{scenarios,real-labs}.ts` implement five deterministic, scored simulations and separate Codespaces setups. All have hints and verify recovery before submission. The catalogue filters on category and difficulty, and supports direct query links. Doc and roadmap discovery are disconnected. `activity-evidence.ts` records manually reported practical work. | Build contextual Forge links from existing competency mappings. Expose scenario facets, follow-up resources and clear simulation/real lab boundaries. Preserve attempts and verify all five simulator flows in a browser. |
| 4. Assessments and portfolio | `content/assessments/` has two banks (ECS IAM and ROSA). `assessment-attempts.ts` already scores single- and multiple-select answers; `pages/assessments/index.astro` presents explanations, remediation and local history. `portfolio.ts` and `portfolio.astro` already support selective local Markdown, JSON and standalone HTML export of progress, knowledge, simulations, practical records and links. | Extend the assessment bank and give checks direct entry points. Present weak outcomes with links. Preserve existing provenance and storage, and extend the current evidence model to capture missing learner-reported records when appropriate. Test export content in the browser. |
| 5. Contribution and trust | `CONTRIBUTING.md`, the issue forms and `docs/community/contribution-review.md` set a public proposal and review lifecycle. Credits are derived from Git and the contributor registry with opt-out. `content.config.ts`, `scripts/check-content.mjs`, and CI enforce metadata, lab safety, review provenance and current link/schema/version checks. `about/content-status.md` documents the status model. | Provide an in-site contribution route with form and issue links. Preserve attribution, review and cost controls. Review the explicit execution evidence trail for AWS claims without assuming that metadata or static checks prove execution. |
| 6. Quality | `.github/workflows/` runs content, schema, examples, broker and freshness checks. `apps/website/test/` covers state and built HTML. The repository lacks a real-browser journey suite. Amplify packages static assets and the optional account API. Sandbox and example infrastructure remain separate from the public learning routes. | Test the six learner/contributor journeys, all simulator variants, search filters, internal links, progress under reload, exports, keyboard and responsive widths. Keep execution of real labs and cloud verification as separately recorded activities. |

## Coverage baseline

The checkout has 152 defined competencies and 209 documentation pages, three of which are excluded from production by `draft: true`. Four competencies have no published page typed as a lesson. Three are the foundational performance outcomes for load testing, profiling and regression testing; the fourth is in Security. All seven Docker and all nine Kubernetes competencies have explanatory lesson pages. Their lesson coverage is entirely editorial draft. A published draft is available to learn from, while the separate `draft: true` flag withholds a route. Neither a mapping nor a status count establishes the depth of a lesson.

Treat Docker and Kubernetes editorial review and safe local practice as the first maturity work. Reuse the existing container foundations capstone, Docker health check lab, Kubernetes lessons and Kubernetes competency lab. Each missing lesson warrants inspection of its existing practices, references and examples before writing new material.

## Deployment and verification baseline

The public homepage responded with HTTP 200. Its headings and entry points diverge from the checkout. Verify local changes with the current build artifact. The first local check passed 321 website unit tests but stopped at build because the installed dependencies were missing the locked Amplify adapter. This baseline cannot establish deploy or runtime health.

## Implementation record

| Phase | Implemented |
| --- | --- |
| 1 | Shared seven-destination Browse menu, homepage learner entry points, breadcrumbs and Pagefind content-type filters. Build packaging now copies Pagefind assets into Amplify's static directory. |
| 2 | Static detail routes for every competency and a derived coverage view. Learning paths, lessons and service roadmaps connect to competency details. The Beanstalk roadmap uses the same seven stages as the other services, with aliases for its historical headings. A conceptual performance lesson and expanded supply-chain policy lesson cover the four outcomes identified above. |
| 3 | Five searchable Forge briefings and contextual links from lessons, labs, incidents, learning paths and applicable service roadmaps. The ECS simulation consistently models a container health check. The Kubernetes storage simulation requires a restart and persistence check. Both retain their scenario IDs and increment their scenario versions. |
| 4 | Five scenario-based assessment banks, topic filtering, question-level competency mappings and study links from missed questions. The portfolio uses the existing local evidence store to include lessons, local labs, capstones and other activity types. Exports preserve the criteria the learner selected and identify external links as learner-supplied. |
| 5 | In-site contribution guidance and documented recipes for checks and Forge. Existing captures are linked with explicit run dates for the ECS rollback, EKS image release and two ROSA labs. Static validation checks declared evidence paths and dates. Existing status windows now surface in page metadata. |
| 6 | Browser regression coverage for six user journeys, five Forge simulations, search, responsive layouts, storage errors, and HTTP 404 handling. The internal link checker now resolves relative paths against their actual published routes. Four evidence or schema links were corrected. |

The implementation uses Astro, Starlight and Amplify's existing static and compute outputs. The competency IDs, public routes and local storage structures are compatible with existing records. Assessment YAML adds topics and optional per-question outcomes. Content metadata adds optional recorded executions. Portfolio JSON version 3 gains an optional activity kind. The only new package is the development-only Chromium automation library.

All 152 competencies have at least one mapped lesson after the content changes. Of those, 64 still have lessons exclusively in Draft status. Seven checks contain 30 questions across 15 topics and map to 27 competencies.

## Verification scope and remaining work

- Extend independent editorial review and local execution coverage for Docker and Kubernetes before broadening the curriculum. Draft lesson availability shows where readers can start and where review remains.
- Attach dated run records to historical AWS claims that still lack structured references. Check scope, environment, version and cleanup against artifacts. A linked record does not independently establish live behavior or validate costs.
- Grow assessment depth beyond the initial banks, especially for advanced architecture and service-specific trade-offs. Retain stable IDs and version substantive scoring changes.
- Continue assistive technology and cross-browser testing. The local browser suite uses Chromium and a static fixture for the signed-out account status. Live GitHub OAuth, Codespaces exercises and AWS workloads require their own test environments.
- The smoke run of the local Docker health exercise used the Podman compatibility API with an isolated container network. It observed a running but unhealthy container and HTTP 404 for the configured probe, then a healthy container and HTTP 200 after repair. Both sample images and the container were removed. The page's existing editorial status records its documented test scope.

## Test results

| Check | Result |
| --- | --- |
| `npm run check` | 336 website unit tests and 41 built-site tests passed. The Amplify bundle built and the internal link and fragment scan found zero failures. Metadata, form, schema and version-watch checks passed. |
| `npm run test:browser` | 14 Chromium cases passed against the static deployment bundle. Coverage includes all six journeys, every Forge scenario, assessment feedback and persistence, three portfolio formats, Pagefind filtering, keyboard navigation, 320/768/1366 px layouts and blocked storage. |
| Axe scan | 14 representative screens checked in both themes. Zero detected violations in the selected WCAG A/AA and best-practice rules. Automated contrast remained inconclusive on the ECS overview, exit-code incident and Forge screens. |
| `npm run check:examples` | Passed using the pinned ShellCheck and Kubeconform tools. Kubeconform accepted 59 of 60 resources, with the existing OpenShift Route schema exception skipped. |
| Broker and cleanup | 19 broker tests and 10 mocked Python cleanup tests passed. CloudFormation template lint passed. |
| Local lab and public links | Local health-check smoke and cleanup passed. The public homepage and GitHub contribution guide both returned HTTP 200. |
| Static payload sample | Built homepage, learning paths, sampled competency and Forge shell HTML measured about 7.3, 51.6, 10.1 and 3.0 KiB after gzip. These are artifact sizes. |

Live deployment, actual GitHub account sync, cloud resource execution and independent editorial review were outside this verification run.
