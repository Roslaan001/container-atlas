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
| **Draft** | Written but not yet reviewed. It may contain mistakes. |
| **Reviewed** | Checked by a second person against the referenced documentation. Not run. The page names who reviewed it. |
| **Locally tested** | Every command and every piece of output was produced on a local machine, with the versions listed on the page. The page names who ran it. |
| **AWS verified** | Exercised in a real AWS account, in the listed Region, on the listed date. The page names who ran it. |
| **Needs revalidation** | Was trusted once, but its review date has passed or a relevant AWS change was announced. |

## Environments

Each page also states its **environment**: where its commands and output were run.

| Environment | Meaning |
|---|---|
| **Conceptual** | Explanation only. Nothing on the page was run. |
| **Simulation** | Output comes from a simulation that models the behaviour, not from the real service. |
| **Local environment** | Run on a local machine, for example with Docker. |
| **AWS environment** | Run in a real AWS account. |

A page can be locally tested while still describing ECS or EKS behaviour that comes from documentation only. When it does, the page says so in that section.

## Evidence

Incidents also say where their logs, errors and output came from: **reproduced in AWS**, **reproduced locally**, or **from AWS documentation**. Evidence is never invented.

## Page types

| Type | What it is |
|---|---|
| **Concept** | An explanation with no hands-on part. |
| **Lesson** | An explanation with steps you can run yourself. |
| **Lab** | A guided build, locally or in your own AWS account. See [all labs](/labs/). |
| **Incident** | A failure to investigate, evidence first and answer last. See the [Incident Library](/incidents/). |
| **Practice** | An AWS best practice with our evidence and a way to check it. See [best practices](/practices/). |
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

A scheduled check marks pages whose `last_reviewed` date is older than their review window, so stale content is visible instead of quietly outdated.

Container Atlas is in **Active Maintenance Mode**. See the [Maintenance Policy](https://github.com/Roslaan001/container-atlas/blob/main/MAINTENANCE.md) for how technical claims, review windows, evidence protections, and upstream AWS changes are governed.
