# Contributing to Container Atlas

Accuracy matters more than volume here: a clear, verified correction to an existing page or behavior is worth more than a speculative page.

**Current scope:** the maintainer selectively reviews evidence-backed proposals for container engineering incidents and safe, reproducible hands-on labs. Focused proposals are also welcome for documentation, learning paths and curriculum, competency mapping, Forge scenarios, tests and quality automation, bug fixes, and infrastructure or CI automation. Reports of broken links and technical errors are welcome. Submit a proposal before starting substantial work; acceptance is not guaranteed.

## First contribution

Start an incident contribution with the [incident proposal form](https://github.com/Roslaan001/container-atlas/issues/new?template=incident-submission.yml), a lab with the [lab proposal form](https://github.com/Roslaan001/container-atlas/issues/new?template=lab-submission.yml), or another focused change with the [general contribution proposal form](https://github.com/Roslaan001/container-atlas/issues/new?template=contribution-proposal.yml). Use the existing bug report and page problem forms for straightforward defects and corrections. The repository has one listed maintainer, who decides whether a proposal fits the project and can be reviewed. An issue or pull request is a proposal, not a commitment to accept or publish it; response times depend on availability.

From a local checkout, use Node.js 22.18 or later:

```console
npm ci
npm run check
```

For changes to scripts, Dockerfiles, Compose files, Kubernetes manifests, or workflows, also run `npm run check:examples`. The dev container provides the additional tools used by the examples.

## Ground rules

1. **Never invent technical evidence.** Commands, output, logs, error messages and events must come from something you actually ran. Say where it came from (`environment`, `tested_with`, and `evidence_source` for incidents).
2. **Never label content `aws-verified` unless you ran it in AWS**, in the Region you list, on the date you list.
3. **Link primary sources.** Prefer official AWS, Kubernetes and Linux documentation. Every lesson, practice, incident and lab beyond `draft` needs at least one reference.
4. **Don't copy AWS documentation or AWS best-practice guides.** Link to them and add what they don't give: why, evidence, trade-offs, how to check.
5. **State your scope.** Under `known_limitations` (shown on the page as "Testing scope and limitations"), say where and how you tested, and what you didn't. Write it as scope, not apology, and never fill a gap with a cause you didn't measure or source: investigate, or say plainly that it's unexplained.

## Incident proposals

Use the [incident submission form](https://github.com/Roslaan001/container-atlas/issues/new?template=incident-submission.yml) for reproducible failures with sanitized evidence, a supported root cause, a recovery check, and prevention guidance. The maintainer reviews proposals selectively and may decline submissions that lack evidence or fall outside the project's current scope.

After a proposal is accepted for work, the maintainer may ask for a focused pull request. Technical review checks correctness against primary references, reproduction evidence, security, clarity, and version assumptions. Do not upload private infrastructure artifacts or credentials; public repository issues are visible to everyone.

Incident proposals must include the environment, symptom, evidence, root cause, remediation, reproduction steps, and sources. General proposals must name the affected area, learner or engineering problem, narrow scope, observable acceptance criteria, evidence and sources, security/privacy/cost implications, and a validation plan. Map work to existing competency IDs where possible; explain why a new outcome is needed rather than creating duplicate competencies.

### Contribution review flow

Follow the [contribution proposal review workflow](docs/community/contribution-review.md) for issue states, decision comments, accepted scope, and closeout. The short version is: triage the issue; record whether it needs information, is accepted for a focused PR, or is declined; then link accepted work to a PR with observable acceptance criteria. Acceptance does not authorize AWS provisioning or guarantee merge or publication.

Review findings belong in PR comments. Check technical correctness and primary references, evidence and reproducibility, security/privacy and permissions, learner clarity and accessibility, version assumptions, duplication and competency mapping, tests, and cost/cleanup where relevant. For labs, use every item in the [lab safety standard](content/docs/about/lab-safety.md). CI success is not technical verification. Use `reviewed` after an independent technical review. When the project's only registered maintainer has reviewed a page and no independent reviewer is available, set `review_mode: sole-maintainer`; the site labels this fallback separately. Use `locally-tested` or `aws-verified` only after the stated environment was actually run and recorded. Reviewers add their own login only when they performed that review.

Run `npm run check:yaml` and `npm run test:contribution-forms` when changing an issue form.

## Lab proposals

Use the [lab proposal form](https://github.com/Roslaan001/container-atlas/issues/new?template=lab-submission.yml) to propose a local, Kubernetes, or AWS exercise. Include learner objectives, mapped competencies, prerequisites, tested versions, required permissions, resource inventory, cost, setup, task prompt, acceptance checks, failure-path cleanup, evidence, and primary references. A proposal is not permission to provision AWS resources; do not create billable infrastructure to complete an issue. If accepted for implementation, use the repository’s lab safety standard and provide cleanup verification before the lab can be published.

Keep the learner challenge independent: don’t disclose a complete solution in the prompt. Distinguish planned environments from those actually tested. Only claim local or AWS execution when you captured the evidence yourself, and do not mark a lab verified from lint results alone.

## Page metadata

Every file in `content/docs/` starts with frontmatter like this. The build and `npm run check` validate it.

```yaml
---
title: Two containers, one exit code: 137
description: One sentence that says what the reader gets.
atlas:
  type: incident          # concept | lesson | practice | incident | lab | case-study | reference | meta
  status: locally-tested  # draft | reviewed | locally-tested | aws-verified | needs-revalidation
  review_mode: independent # independent | sole-maintainer; default: independent
  last_reviewed: 2026-11-19
  level: intermediate     # beginner | intermediate | advanced | expert
  environment: local      # conceptual | simulated | local | aws
  evidence_source: reproduced-local   # incidents only
  services: [Local, ECS, EKS]          # incidents only: builds the Incident Library tables
  symptoms:                            # incidents only: what a reader would search for; `code` allowed
    - 'Exit code 137'
    - '`OOMKilled`'
  tested_with: [Podman 6.1.3, python:3.13-alpine image]
  verified_by: [Roslaan001]           # GitHub logins of who ran it; required for locally-tested and aws-verified
  reviewed_by: []                      # GitHub logins of who checked it; required for reviewed
  competencies: [foundations.diagnose.oom]
  references:
    - title: Troubleshooting Amazon ECS OutOfMemoryError errors
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/out-of-memory.html
  known_limitations:
    - ECS behaviour taken from documentation, not yet reproduced in AWS.
---
```

See [Content status and trust](content/docs/about/content-status.md) for what each status means.

## Adding things

The sections below document repository schemas and review standards. Lessons, competencies, practices, and general features may be proposed through the general contribution form; wait for maintainer agreement before starting substantial work. Lab proposals use the dedicated form and review requirements above.

| You want to add | Where | Start from |
|---|---|---|
| A competency | `content/competencies/<domain>.yaml` | An existing entry. Write the outcome as something a learner can *do*. |
| A lesson or concept | `content/docs/<area>/` | `foundations/what-is-a-container.md` |
| A best practice | `content/docs/practices/` | `practices/handle-sigterm.md` |
| An incident | `content/docs/incidents/` | `incidents/exit-code-137.mdx` |
| A lab | `content/docs/<service>/` and `labs/<lab>/` | `ecs/express-first-deployment.mdx` |
| A knowledge check | `content/assessments/*.yaml` | `containers-and-docker.yaml` |
| A Forge scenario | `apps/website/src/forge/scenarios.ts` | `ecs-health-check` |

Some pages are **generated from this metadata**, so you don't edit them by hand:

- the [Incident Library](content/docs/incidents/index.mdx) tables, from each incident's `services`, `symptoms` and `level`;
- the Labs page (`apps/website/src/pages/labs.astro`), from each lab's `lab:` block;
- the roadmap, from `competencies`, and the homepage's "Recently updated" list.

Every published page needs **a link from its section's overview** (`content/docs/<section>/index.md`). `npm run check` fails if a published lesson, lab, practice, incident or other page isn't linked from its overview, so every page in the production site can be found without the sidebar. Pages with `draft: true` are excluded from production and do not need a live overview link until they are ready to publish; an overview may describe them as planned work without linking to the unpublished route.

### Lessons and competency relationships

Lessons are canonical Knowledge Layer content. Link them to one or more observable competency IDs in `atlas.competencies`; do not restate the same explanation in a path or lab. A lesson should state its prerequisites in learner-facing prose (the page also shows prerequisites from the competency graph), learning objectives, conceptual explanation, practical example, safe commands and expected observations, common mistakes, troubleshooting, security/cost concerns where relevant, exercises, official references, related next lessons and current verification limits. Use a diagram when it communicates relationships more clearly than prose. Do not invent command output: label conceptual examples and distinguish expected output from results actually observed.

New competencies belong in `content/competencies/*.yaml`. Give each a unique dotted ID, observable outcome, domain, difficulty, relevant roles, prerequisite IDs and assessment criteria a learner can verify. Also record canonical `related_lessons`, `related_paths` and `related_labs` values; use an empty related-labs list where no lab exists yet, rather than inventing one. Prerequisites must form a directed acyclic graph. The roadmap and role paths use this graph, so add edges only when the earlier skill is genuinely needed.

Keep lesson status at `draft` until an independent reviewer checks claims against the linked references. When the sole registered maintainer has done the review, use `review_mode: sole-maintainer` to disclose that fallback. A review status does not mean commands were run; use `locally-tested` only with a real local execution record and `aws-verified` only after execution in the declared AWS Region. State version-sensitive assumptions and known limitations explicitly.

### Knowledge checks and Forge

In a knowledge check, list topics and the assessment's competency IDs. Map each new question to the specific outcome it tests. Give a realistic decision, plausible alternatives, an explanation and published remediation links. Keep question IDs stable and increment the version when changing questions or scoring. A score is browser-local study history.

For a Forge proposal, include the scenario premise, competency IDs, initial evidence, progressive hints, a plausible remediation that fails, and the checks that establish recovery. Label generated evidence as simulated. Keep the post-change evidence consistent with the chosen remediation, keep scenario IDs stable, and increment the version when changing the behavior. Include a simulator regression and describe any separate Codespaces environment in its own lab instructions.

Run `npm run check` and `npm run test:browser` for changes to the learner experience. Install the test browser with `npx playwright-core install chromium` or set `ATLAS_CHROMIUM_PATH` to a compatible Chromium binary. The browser suite serves the built Amplify static output locally and exercises all five simulations, search, and local storage and exports.

### Incidents

An incident teaches investigation, not memorisation. Include: briefing, impact, evidence, questions to answer before the hints, progressive hints in `<details>`, root cause, a tested resolution, prevention, lessons learned and a senior engineer challenge. A good incident contains a plausible wrong answer, like the teammate's "both are OOM" in the exit 137 incident.

### Labs

Every AWS lab follows the [lab safety standard](content/docs/about/lab-safety.md), and the build checks its metadata: priced cost disclosure, resource inventory, required permissions, and cleanup verification. Local labs must also document prerequisites, environment assumptions, validation, and cleanup. CI lints every `labs/*/stack.yaml` and `evidence/*/stack.yaml` with [cfn-lint](https://github.com/aws-cloudformation/cfn-lint); run `pip install cfn-lint && cfn-lint labs/*/stack.yaml evidence/*/stack.yaml` before you push.

### Credit

Contributors whose work is accepted are credited on the relevant pages and on the [Contributors](content/docs/about/contributors.mdx) page:

- **Written by** comes from Git history automatically.
- **Reviewed by** and **Verified by** come from the page's frontmatter. Add your GitHub login when you check a page against its references (`reviewed_by`) or run it in AWS or locally (`verified_by`). Status `reviewed` requires `reviewed_by`, and `aws-verified` and `locally-tested` require `verified_by`. A reviewer must be someone other than the page's authors.

For accepted page work, add a record to `content/contributors.yaml` so Git authorship, review, and verification can be attributed. For accepted non-page work such as a Forge scenario, testing, infrastructure, or community support, add a short `contributions` record with a category, summary, and public merged PR or issue URL. Add records only for accepted work and with the contributor's consent; proposals and unmerged PRs are not contribution credits. `hidden: true` opts out of all public credit. Git-only author names can be linked through `git_names`; commits from a GitHub noreply address are matched without it. A page with `reviewed_by` must have every Git author identifiable through one of these methods so the check can validate the review status. Use `notes` only for contributions without a public PR or issue. Never put an email address in that file; `npm run check` rejects it. The contributor page shows these records without aggregating them into a score or leaderboard.

### Images

Put images in an `images/` folder next to the page, name them after the page, and reference them with a relative path:

```md
![The ECS console's Tasks tab, with the stopped task's exit code 137 highlighted](./images/exit-code-137-stopped-task.png)
```

The build converts them to WebP, sizes them, and lazy-loads them. `npm run check` fails if an image has no alt text, is hotlinked from another site, uses an absolute path (which skips that optimisation), is missing, is too large (500 KB, or 200 KB for SVG), or isn't used by any page.

- **Use an image only when it shows something text can't**: a console screen readers will look for, a diagram of how traffic flows. Commands, logs and errors stay as text, so readers can copy and search them.
- **Write alt text that says what the image shows and why it matters**, not "screenshot". If the image holds information, such as a value in a console, also say it in the text.
- **Diagrams:** prefer SVG. Give it a solid background, or check it in both the light and dark themes, because transparent diagrams often disappear in dark mode.
- **Screenshots:** crop to what matters, and **redact account IDs, ARNs, IP addresses, email addresses, hostnames and anything that looks like a key or token** before committing. Git history keeps everything, so a leak can't be undone by deleting the file later.
- **Only add images you made or that are licensed for reuse.** Note the source and licence under the image if you didn't make it. Don't use AWS logos or service icons except as the [AWS trademark guidelines](https://aws.amazon.com/trademark-guidelines/) allow.

### Evidence scripts

Incidents and labs that show AWS output keep the script that produced it in `evidence/<incident>/`. Scripts must clean up after themselves on exit, including on failure, and state their cost in a header comment. Add an `atlas.execution_evidence` entry with the captured file's repository-relative `path` and its actual run `date` when documenting a new verification. Link a sanitized run record under `evidence/` or `labs/`. Keep the review date and lab pricing date separate. The validator checks that linked files exist and have a date.

## Reviewing a page

A page moves from `draft` to `reviewed` when someone other than its author has checked it, and that person adds their GitHub login to `reviewed_by`. If the project has only one registered maintainer, that maintainer may set `review_mode: sole-maintainer` and add their own login until an independent reviewer is available. The site labels this fallback separately and the check permits it only for the sole registered maintainer. Map private-email Git author names in `content/contributors.yaml` so the check can establish authorship. A review is a check of the claims, not of the writing style:

1. **Every technical claim has a source.** Follow each reference link and confirm it says what the page says, today. Note the date you checked.
2. **Every command, log and error came from a run.** For `locally-tested` and `aws-verified` pages, find the evidence: `tested_with`, and for incidents and labs the script in `evidence/` or `labs/`. If you can, run it. A page that shows output nobody produced can't pass review.
3. **The status is honest.** `aws-verified` needs a run in AWS; `locally-tested` a run on a machine. If the page claims more than was done, lower the status rather than approve it.
4. **"Testing scope and limitations" (`known_limitations`) says what wasn't covered,** as scope, without excuses, and without causes nobody measured.
5. **Labs:** the cost disclosure is priced for the stated Region, cleanup deletes everything, and `verify-cleanup.sh` proves it (see the [lab safety standard](content/docs/about/lab-safety.md)).
6. **A learner can follow it.** Prerequisites are linked, and the competencies listed in the frontmatter are what the page actually teaches.

Leave what you found as review comments on the pull request. When everything holds, approve it and add yourself to `reviewed_by` in a commit on the same pull request.

## Before you open a pull request

```console
npm install
npm run check
npm run check:examples
```

`npm run check` checks content metadata, builds the site, and checks internal links. `npm run check:examples` runs static checks over shell scripts, Dockerfiles, Kubernetes manifests, and GitHub Actions workflows. It uses Docker by default; set `CONTAINER_ENGINE=finch` to use Finch. CloudFormation is linted in CI with `cfn-lint`.

Static checks do not run examples or verify AWS behavior. Keep `atlas.status`, `tested_with`, `verified_by`, and `last_reviewed` tied to the review or execution you actually performed.

## Licensing of contributions

By contributing, you agree that your content contributions under `content/` are licensed under CC BY 4.0, and your code contributions under Apache 2.0.
