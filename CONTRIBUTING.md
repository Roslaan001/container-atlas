# Contributing to Container Atlas

Accuracy matters more than volume here: a clear, verified correction to an existing page or behavior is worth more than a speculative page.

**Where to start:** issues reporting AWS behavior changes, broken links, reproduction errors, or outdated API parameters are prioritized. Any technical modification should identify the original claim, the vendor documentation or reproduction evidence, affected files, and verification steps.

## First contribution

Small corrections to existing documentation or code can go straight into a pull request; an issue is not required first. For a new lab or incident, use its proposal form so the scope, evidence, cost, and maintenance needs can be reviewed before work begins. The repository is currently maintained by one listed maintainer, so review and response times depend on availability.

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

## Community submissions

Use the [incident submission form](https://github.com/Roslaan001/container-atlas/issues/new?template=incident-submission.yml) for reproducible failures with sanitized evidence, a supported root cause, a recovery check, and prevention guidance. Use the [lab proposal form](https://github.com/Roslaan001/container-atlas/issues/new?template=lab-submission.yml) before building a new lab so the maintainer can review prerequisites, cost, permissions, validation, cleanup, and maintenance scope.

An issue is a proposal for review, not an automatic publication. Maintainers may ask for a small pull request after agreeing on scope. Technical review checks correctness against primary references, reproduction evidence, security, clarity, version assumptions, cost disclosure, and cleanup. Do not upload private infrastructure artifacts or credentials; public repository issues are visible to everyone.

The repository checks that lab proposals keep required questions about validation and cleanup, cost, security, and evidence; incident proposals keep required environment, symptom, evidence, root-cause, remediation, reproduction, and source questions. Run `npm run check:yaml` and `npm run test:contribution-forms` when changing an issue form.

## Page metadata

Every file in `content/docs/` starts with frontmatter like this. The build and `npm run check` validate it.

```yaml
---
title: Two containers, one exit code: 137
description: One sentence that says what the reader gets.
atlas:
  type: incident          # concept | lesson | practice | incident | lab | case-study | reference | meta
  status: locally-tested  # draft | reviewed | locally-tested | aws-verified | needs-revalidation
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

| You want to add | Where | Start from |
|---|---|---|
| A competency | `content/competencies/<domain>.yaml` | An existing entry. Write the outcome as something a learner can *do*. |
| A lesson or concept | `content/docs/<area>/` | `foundations/what-is-a-container.md` |
| A best practice | `content/docs/practices/` | `practices/handle-sigterm.md` |
| An incident | `content/docs/incidents/` | `incidents/exit-code-137.mdx` |
| An AWS lab | `content/docs/<service>/` and `labs/<lab>/` | `ecs/express-first-deployment.mdx` |

Some pages are **generated from this metadata**, so you don't edit them by hand:

- the [Incident Library](content/docs/incidents/index.mdx) tables, from each incident's `services`, `symptoms` and `level`;
- the Labs page (`apps/website/src/pages/labs.astro`), from each lab's `lab:` block;
- the roadmap, from `competencies`, and the homepage's "Recently updated" list.

Every published page needs **a link from its section's overview** (`content/docs/<section>/index.md`). `npm run check` fails if a published lesson, lab, practice, incident or other page isn't linked from its overview, so every page in the production site can be found without the sidebar. Pages with `draft: true` are excluded from production and do not need a live overview link until they are ready to publish; an overview may describe them as planned work without linking to the unpublished route.

### Lessons and competency relationships

Lessons are canonical Knowledge Layer content. Link them to one or more observable competency IDs in `atlas.competencies`; do not restate the same explanation in a path or lab. A lesson should state its prerequisites in learner-facing prose (the page also shows prerequisites from the competency graph), learning objectives, conceptual explanation, practical example, safe commands and expected observations, common mistakes, troubleshooting, security/cost concerns where relevant, exercises, official references, related next lessons and current verification limits. Use a diagram when it communicates relationships more clearly than prose. Do not invent command output: label conceptual examples and distinguish expected output from results actually observed.

New competencies belong in `content/competencies/*.yaml`. Give each a unique dotted ID, observable outcome, domain, difficulty, relevant roles, prerequisite IDs and assessment criteria a learner can verify. Also record canonical `related_lessons`, `related_paths` and `related_labs` values; use an empty related-labs list where no lab exists yet, rather than inventing one. Prerequisites must form a directed acyclic graph. The roadmap and role paths use this graph, so add edges only when the earlier skill is genuinely needed.

Keep lesson status at `draft` until an independent reviewer checks claims against the linked references. `reviewed` does not mean commands were run; use `locally-tested` only with a real local execution record and `aws-verified` only after execution in the declared AWS Region. State version-sensitive assumptions and known limitations explicitly.

### Incidents

An incident teaches investigation, not memorisation. Include: briefing, impact, evidence, questions to answer before the hints, progressive hints in `<details>`, root cause, a tested resolution, prevention, lessons learned and a senior engineer challenge. A good incident contains a plausible wrong answer, like the teammate's "both are OOM" in the exit 137 incident.

### AWS labs

Every AWS lab must meet the [lab safety standard](content/docs/about/lab-safety.md), and the build enforces the metadata part of it: a priced cost disclosure, a resource inventory, the permissions needed, and a cleanup verification command. Start from `labs/ecs-express-first-deployment/`, which has a CloudFormation stack, `cleanup.sh`, a read-only `verify-cleanup.sh`, and a `lab-test.sh` that runs the whole lab end to end so it can be re-verified. `labs/beanstalk-cluster-first-environment/` shows the patterns for harder cases: resources that AWS deletes on its own schedule (cleanup waits, and treats a failed AWS call as "still there", never as "gone"), a minimum AWS CLI version check, and `START_AT` to resume a long run after a failure. Open an issue before starting a new lab, because labs are expensive to maintain. CI lints every `labs/*/stack.yaml` and `evidence/*/stack.yaml` with [cfn-lint](https://github.com/aws-cloudformation/cfn-lint); run `pip install cfn-lint && cfn-lint labs/*/stack.yaml evidence/*/stack.yaml` before you push.

### Credit

Contributors are credited on the pages they work on and on the [Contributors](content/docs/about/contributors.mdx) page:

- **Written by** comes from Git history automatically.
- **Reviewed by** and **Verified by** come from the page's frontmatter. Add your GitHub login when you check a page against its references (`reviewed_by`) or run it in AWS or locally (`verified_by`). Status `reviewed` requires `reviewed_by`, and `aws-verified` and `locally-tested` require `verified_by`. A reviewer must be someone other than the page's authors.

Add yourself to `content/contributors.yaml` to be named in those fields, to link your commits to your GitHub profile (list the author names you commit with in `git_names`; commits from your GitHub noreply address are matched without it), or to record contributions Git can't see, such as reporting an AWS change, in `notes`. To opt out of being named anywhere, add `hidden: true`. Never put an email address in that file; `npm run check` rejects it.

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

Incidents and labs that show AWS output keep the script that produced it in `evidence/<incident>/`. Scripts must clean up after themselves on exit, including on failure, and state their cost in a header comment.

## Reviewing a page

A page moves from `draft` to `reviewed` when someone other than its author has checked it, and that person adds their GitHub login to `reviewed_by` (the check refuses a page reviewed only by its own authors). A review is a check of the claims, not of the writing style:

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
