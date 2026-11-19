---
title: Content status and trust
description: What each content status means, and how Container Atlas keeps content from going stale.
atlas:
  type: meta
  status: reviewed
  last_reviewed: 2026-11-19
---

AWS services change constantly, so every page carries a status that tells you how far you can trust it.

| Status | Meaning |
|---|---|
| **Draft** | Written but not yet reviewed. It may contain mistakes. |
| **Reviewed** | Checked by a second person against the referenced documentation. Not run. |
| **Locally tested** | Every command and every piece of output was produced on a local machine, with the versions listed on the page. |
| **AWS verified** | Exercised in a real AWS account, in the listed Region, on the listed date. |
| **Needs revalidation** | Was trusted once, but its review date has passed or a relevant AWS change was announced. |

Each page also states its **environment**: *conceptual*, *simulated*, *local* or *aws*. A page can be locally tested while still describing ECS or EKS behaviour that comes from documentation only. When it does, the page says so in that section.

## Rules the site enforces

These are checked automatically when the site is built:

- **AWS verified** requires an AWS Region and the tested versions.
- **Locally tested** requires the tested versions.
- **Incidents** must state where their evidence came from. Logs and error messages are never invented.
- Lessons, practices, incidents and labs that have moved beyond draft must cite at least one reference.

A scheduled check marks pages whose `last_reviewed` date is older than their review window, so stale content is visible instead of quietly outdated.
