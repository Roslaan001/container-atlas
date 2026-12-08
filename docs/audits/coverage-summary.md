# Container Atlas coverage summary

**Snapshot:** PR #49 branch `bfc9099`, 7 December 2026. This is a repository audit, not a live-site or AWS execution certification. The local worktree includes uncommitted user changes that are not counted as part of the PR baseline.

| Area | Current state | Evidence and confidence |
|---|---|---|
| Knowledge | **Strong existing AWS reference; beginner and breadth coverage partial.** 27 draft beginner lessons cover foundations, Docker and Kubernetes; extensive existing AWS service and operations content is present. | Content inventory/frontmatter in `content/docs/`; 167 pages, 78 status-draft pages. Existence is not equivalent to adequate depth. |
| Learning | **Partial.** Competency graph, seven generated role paths, eight service roadmaps and browser-local tracking exist. | `content/competencies/`, `apps/website/src/pages/paths.astro`, `roadmap.astro`, `progress.ts`. No placement onboarding or implemented assessment engine. |
| Engineering | **Partial.** Ten published AWS lab pages and seventeen incident investigations; lab safety metadata is strong. | `apps/website/src/pages/labs.astro`, `content/docs/incidents/`, lab frontmatter. No published beginner local Docker/Kubernetes path, and competency-to-lab links are not populated comprehensively. |
| Product and UX | **Good static foundation; some user journeys unverified.** Search, navigation, responsive CSS, chooser, cost estimator and local progress exist. | Astro/Starlight and `apps/website/src`; no browser accessibility/viewport audit was executed for this report. |
| Technical quality | **Good automated content/site checks; incomplete coverage of cross-layer contracts.** | Root `npm run check`, integrity tests, scheduled external link checks and CI. Does not establish AWS execution, accessibility conformance or complete cross-layer relationships. |
| Open-source maturity | **Useful baseline; governance gaps remain.** Contribution guide, issue forms, PR template, contributor registry and ADRs exist. | `CONTRIBUTING.md`, `.github/ISSUE_TEMPLATE/`, `.github/PULL_REQUEST_TEMPLATE.md`, `docs/adr/`. No Code of Conduct or explicit release/ownership policy found. |

## Inventory facts

- PR #49 tracks 165 content files: 104 lessons, 17 incidents, 12 lab pages, 7 practices, 2 concepts and 23 meta pages. The current worktree has two additional untracked draft lab pages, for 167 Markdown/MDX files total.
- In the current worktree, 40 pages are labelled `aws-verified`, 49 `locally-tested`, 78 `draft`; the two untracked additions are draft.
- 141 competencies across 16 domains.
- 31 beginner milestone competencies carry the newer related lesson/path and written assessment-criteria metadata; their `related_labs` arrays are empty. These criteria are not executable assessments.
- Ten lab pages are published from the PR branch by the `draft: true` visibility rule; eight are labelled AWS-verified and two have editorial status draft. AWS is the run target for all ten. Two additional local lab pages use `draft: true` and are not included in PR #49.
- Seventeen incidents: fifteen AWS-verified and two locally tested.
- Progress is localStorage-based and learner-entered; no server-side learner record or cross-device sync is part of the public documentation architecture.

## Critical distinction

“AWS-verified” and “locally-tested” are repository assertions backed by page metadata and the project’s editorial process. This audit did not rerun every AWS resource or lab. New beginner lessons remain draft, and PR #49 is open with GitHub reporting merge conflicts. Treat claims about completion accordingly.

## Files in this audit set

- [Comprehensive audit](comprehensive-gap-closure-audit.md)
- [Detailed gap matrix](comprehensive-gap-matrix.md)
- [Architecture review](architecture-review.md)
- [Remaining roadmap](../roadmap/gap-closure-roadmap.md)
