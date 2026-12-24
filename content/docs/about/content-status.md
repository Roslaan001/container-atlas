---
title: Content status and trust
description: What each content status means, and how Container Atlas keeps content from going stale.
atlas:
  type: meta
  status: draft
  last_reviewed: 2026-11-19
---

AWS services change constantly, so every page carries a status that tells you how far you can trust it. The labels under each page title link here.

## Status

| Status | Meaning |
|---|---|
| **Draft** | Written and awaiting technical review. Some draft content is published for study. A separate page-level draft flag withholds unfinished routes. |
| **Reviewed** | Checked against the referenced documentation by someone other than the page's authors. Not run. The reviewer is named on the page. |
| **Locally tested** | Every command and every piece of output was produced on a local machine, with the versions listed on the page. The page names who ran it. |
| **AWS verified** | Exercised in a real AWS account, in the listed Region, on the listed date. The page names who ran it. |
| **Needs revalidation** | Was trusted once, but its review date has passed or a relevant AWS change was announced. |

When the project has only one registered maintainer and no independent reviewer is available, that maintainer can set `review_mode: sole-maintainer`. The page keeps `status: reviewed`, names the maintainer, and displays **Maintainer reviewed** so readers can distinguish the fallback from independent review.

## Environments

Each page also states its **environment**: where its commands and output were run.

| Environment | Meaning |
|---|---|
| **Conceptual** | An explanation or planned procedure without a recorded run for that environment. |
| **Simulation** | Output comes from a simulation that models the behaviour, not from the real service. |
| **Local environment** | Run on a local machine, for example with Docker. |
| **AWS environment** | Run in a real AWS account. |

A page can be locally tested while still describing ECS or EKS behaviour that comes from documentation only. When it does, the page says so in that section.

## Evidence

Incidents say whether their evidence was reproduced in AWS, reproduced locally or drawn from AWS documentation. Forge browser scenarios use labelled sample evidence. Where a page links a captured execution record, its run date is distinct from the review date and from the date used to price an AWS lab.

The [competency coverage view](/coverage/) lists lesson and activity availability separately from content status.

## Page types

| Type | What it is |
|---|---|
| **Concept** | An explanation with no hands-on part. |
| **Lesson** | An explanation with steps you can run yourself. |
| **Lab** | A guided build, locally or in your own AWS account. See [all labs](/labs/). |
| **Incident** | A failure to investigate, evidence first and answer last. See the [Incident Library](/incidents/). |
| **Practice** | An AWS best practice with evidence from Container Atlas and a way to check it. See [best practices](/practices/). |
| **Reference** | Tables and cheat sheets to look things up. |

## Levels

| Level | Who it's for |
|---|---|
| **Beginner** | New to the topic. Needs only the pages it links as prerequisites. |
| **Intermediate** | Has deployed containers before and wants to understand or tune what happens. |
| **Advanced** | Runs production workloads and is debugging or designing for edge cases. |
| **Expert** | Deep internals and trade-offs, for people who already operate the service at scale. |

The [learning paths](/paths/) order pages so that each level's prerequisites come first.

## Rules the site enforces

These are checked automatically when the site is built:

- **AWS verified** requires an AWS Region and the tested versions.
- **Locally tested** requires the tested versions.
- **Incidents** must state where their evidence came from. Logs and error messages are never invented.
- Lessons, practices, incidents and labs that have moved beyond draft must cite at least one reference.

A scheduled check reports pages whose `last_reviewed` date is older than their review window, so stale content is visible instead of quietly outdated. A separate release watch checks selected, version-sensitive tools recorded in `tested_with` against their latest stable GitHub releases. For repositories whose release tags have a fixed prefix, `content/version-watches.yaml` records that prefix so the version can still be compared correctly. A newer release creates a review warning and workflow summary; it does not change the page's trust status or claim that its instructions are broken. The weekly check also compares vendored Kubernetes schema files with their recorded upstream source and checksum; upstream changes are warnings only. See [`content/version-watches.yaml`](https://github.com/Roslaan001/container-atlas/blob/main/content/version-watches.yaml) and [`content/kubernetes-custom-resource-schemas.json`](https://github.com/Roslaan001/container-atlas/blob/main/content/kubernetes-custom-resource-schemas.json) for the source records.

## Static validation is not verification

Pull request CI and deployment run `scripts/check-examples.sh` against the repository's maintained examples. It checks shell syntax across scripts; ShellCheck errors across the shell library and warning-level findings in changed shell scripts; Dockerfiles with Hadolint; Docker Compose configurations; Kubernetes manifests against the Kubernetes 1.37.0 schema with Kubeconform; and GitHub Actions workflows with actionlint. Kubeconform also uses pinned, checked-in schemas for the EKS IngressClassParams, Karpenter NodePool and Kyverno ImageValidatingPolicy examples. The Kyverno starter template is structurally validated, but its TODO rules mean it is not an operational policy. The OpenShift Route manifest remains an explicit review-only exception because a compatible OpenShift 4.22 schema is not available. `npm run check` also parses GitHub issue forms and Compose YAML, checks that every custom API group in lab and evidence manifests is accounted for in the schema inventory, and the separate sandbox CI job runs `cfn-lint` against CloudFormation templates.

These tools check syntax, known schemas and static rules. They do not run an example, contact AWS, prove that a service behaves as described, or change `status`, `verified_by`, `tested_with` or `last_reviewed`. `locally-tested` and `aws-verified` still require the evidence described above. For a verified page, `tested_with` records the versions actually used; a CI linter version is not a substitute for those runtime versions. The custom-resource inventory in [`content/kubernetes-custom-resource-schemas.json`](https://github.com/Roslaan001/container-atlas/blob/main/content/kubernetes-custom-resource-schemas.json) records schema provenance and the remaining Route exception. A new custom API group fails the inventory check until its schema or review-only status is recorded.

Run the static example checks locally with `npm run check:examples`; they require Docker or Finch when the corresponding linter is not installed on the host. The pinned linter image versions and Kubernetes schema target are in `scripts/check-examples.sh`.

