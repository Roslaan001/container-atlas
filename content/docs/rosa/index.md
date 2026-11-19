---
title: Red Hat OpenShift Service on AWS (ROSA)
description: Managed OpenShift on AWS, compared with Amazon EKS. This section is planned; here is what already exists and what is coming.
sidebar:
  order: 0
  label: Overview (planned)
atlas:
  type: meta
  status: draft
  last_reviewed: 2026-11-20
  references:
    - title: What is Red Hat OpenShift Service on AWS?
      url: https://docs.aws.amazon.com/rosa/latest/userguide/what-is-rosa.html
    - title: Red Hat OpenShift Service on AWS pricing
      url: https://aws.amazon.com/rosa/pricing/
---

:::note[Planned section]
There's no ROSA lesson or lab yet. ROSA needs a Red Hat account as well as an AWS account and has its own service fees, so the first ROSA content will be conceptual, clearly marked as such. The [roadmap](/roadmap/#rosa) lists the planned competencies.
:::

## Facts we've checked

From the AWS documentation and pricing page, checked on 2026-11-19 and 2026-11-20:

- ROSA is a managed service for running the Red Hat OpenShift Kubernetes platform on AWS, **jointly supported and operated by AWS and Red Hat** ([What is ROSA?](https://docs.aws.amazon.com/rosa/latest/userguide/what-is-rosa.html)).
- ROSA with hosted control planes charges a **US$0.25 per hour** cluster fee, plus **US$0.171 per hour for every 4 vCPUs** of worker nodes, **on top of** the AWS infrastructure it runs on ([ROSA pricing](https://aws.amazon.com/rosa/pricing/)).

## Already on the site

- [Choosing an AWS container service](/architecture/choosing-a-service/) explains when ROSA is worth its fees: mainly when an organisation has standardised on OpenShift.
- The Kubernetes content in the [EKS section](/eks/) applies to OpenShift too, because OpenShift is built on Kubernetes.

## Coming next

1. A concept page: ROSA compared with EKS, covering what OpenShift adds, what it costs and who operates what.
2. Security Context Constraints: why an image that runs on EKS can be refused on OpenShift.
