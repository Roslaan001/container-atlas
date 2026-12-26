---
title: ROSA compared with Amazon EKS
description: What Red Hat OpenShift Service on AWS adds on top of Kubernetes, who runs what, what it costs next to EKS, and when that's worth it. A concept page, from AWS and Red Hat documentation.
sidebar:
  order: 1
  label: ROSA compared with EKS
atlas:
  type: concept
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: beginner
  environment: conceptual
  competencies:
    - rosa.concepts.openshift-vs-eks
    - finops.compare.cost-shape
  references:
    - title: What is Red Hat OpenShift Service on AWS?
      url: https://docs.aws.amazon.com/rosa/latest/userguide/what-is-rosa.html
    - title: Overview of responsibilities for ROSA
      url: https://docs.aws.amazon.com/rosa/latest/userguide/rosa-responsibilities.html
    - title: Getting started with ROSA with hosted control planes
      url: https://docs.aws.amazon.com/rosa/latest/userguide/getting-started-hcp.html
    - title: Set up to use ROSA
      url: https://docs.aws.amazon.com/rosa/latest/userguide/set-up.html
    - title: ROSA support
      url: https://docs.aws.amazon.com/rosa/latest/userguide/rosa-support.html
    - title: ROSA pricing
      url: https://aws.amazon.com/rosa/pricing/
    - title: ROSA FAQs
      url: https://aws.amazon.com/rosa/faqs/
    - title: Amazon EKS pricing
      url: https://aws.amazon.com/eks/pricing/
  known_limitations:
    - Pricing figures and capability comparisons are taken from AWS and Red Hat documentation (checked 2026-11-20, reviewed 2026-12-14 alongside live ROSA HCP runs in evidence/rosa-hcp/live-labs-2026-12-14.md, and updated 2026-12-26 for EKS Auto Mode management fees and EKS Capabilities).
    - The AWS documentation disagrees with itself about which AWS Support plan you need to open ROSA technical cases, so this page doesn't state one. Check the ROSA support page for your account.
---

**Red Hat OpenShift Service on AWS (ROSA)** runs Red Hat's OpenShift, a Kubernetes distribution with a lot added on top, as a managed service in AWS. **Amazon EKS** runs upstream Kubernetes and leaves most of what goes on top to you. ROSA runs worker nodes on EC2 capacity in your account. EKS supports EC2-backed nodes and Fargate, with Auto Mode available for managed EC2 capacity. The differences are in what's included, who operates it and what you pay.

<!-- This is a concept page: it's built from documentation, not from a cluster we ran. -->

## Who runs what

ROSA is, in AWS's words, "jointly supported and operated by AWS and Red Hat", with "24-hour Red Hat site reliability engineer (SRE) support" and a "99.95% uptime service-level agreement" ([What is ROSA?](https://docs.aws.amazon.com/rosa/latest/userguide/what-is-rosa.html)).

| | ROSA | EKS |
|---|---|---|
| Control plane | Operated by Red Hat. With **hosted control planes (HCP)**, it runs in Red Hat-owned AWS accounts | Operated by AWS |
| Worker nodes | Red Hat manages their versions; you create machine pools. Only Red Hat Enterprise Linux CoreOS workers are supported ([FAQ](https://aws.amazon.com/rosa/faqs/)) | You choose and manage them, or let EKS Auto Mode do it |
| Upgrades | Red Hat runs the process; **you schedule** maintenance upgrades and test your applications ([responsibilities](https://docs.aws.amazon.com/rosa/latest/userguide/rosa-responsibilities.html)) | You start them, cluster by cluster |
| Your applications and data | Yours | Yours |
| Support | Cases can be opened with either AWS or Red Hat and are routed to the right team; includes Red Hat Premium Support ([support](https://docs.aws.amazon.com/rosa/latest/userguide/rosa-support.html)) | AWS Support |

Red Hat also operates the platform's own services in the cluster, which on EKS would be your job. The responsibilities page lists things like the image registry and the router.

## What OpenShift adds on top of Kubernetes

The AWS and Red Hat pages name these as part of ROSA:

- **A web console** with separate Administrator and Developer views ([getting started](https://docs.aws.amazon.com/rosa/latest/userguide/getting-started-hcp.html)).
- **The `oc` CLI**, which "provides commands to create applications and manage OpenShift Container Platform projects", plus CLIs for pipelines (`tkn`) and serverless (`kn`).
- **Developer workflows**: a Developer Catalog and Source-to-Image builds that turn source code into an image in the cluster.
- **CI/CD and GitOps**: OpenShift Pipelines (Tekton) and OpenShift GitOps (Argo CD), installable as Red Hat operators via OperatorHub.
- **Routes**, OpenShift's way of exposing applications, served by the built-in router.
- **OperatorHub**, for installing and upgrading add-on software into the cluster.
- **Built-in services**: logging, metrics and monitoring; an integrated image registry backed by Amazon S3; and a built-in OAuth server for logins.
- **A stricter security model by default**, built around **Security Context Constraints (SCCs)**. That's covered in the dedicated [Security Context Constraints](/rosa/security-context-constraints/) guide, so it isn't repeated here.

On EKS you can get most of these capabilities too. Some require you to select and operate add-ons or AWS integrations, while EKS Auto Mode and EKS Capabilities manage specific platform features. Examples include ingress, GitOps, monitoring, and registry services such as Amazon ECR.

## What it costs

| | ROSA with hosted control planes | Amazon EKS |
|---|---|---|
| Per cluster | **US$0.25 per hour** | **US$0.10 per hour** in standard support; US$0.60 in extended support |
| Per worker capacity | **US$0.171 per hour for every 4 vCPUs** of worker nodes | No EKS worker service fee for standard EC2 capacity; Auto Mode adds an instance-type-based management fee |
| AWS infrastructure (EC2, EBS, load balancers, data transfer) | Billed separately, on top | Billed separately, on top |
| Commitments | Optional 1-year and 3-year service-fee contracts, 33–55% off the worker fee | None |

Prices from the [ROSA](https://aws.amazon.com/rosa/pricing/) and [EKS](https://aws.amazon.com/eks/pricing/) pricing pages, 2026-11-20.

A worked example, service fees only: a cluster with **three 4-vCPU workers** costs about **US$0.76 per hour** on ROSA (0.25 + 3 × 0.171) and **US$0.10** on an EKS cluster with standard EC2 worker capacity, before the same EC2 bill on both. EKS Auto Mode adds a separate management fee. The per-vCPU fee means the gap grows with the size of your cluster.

## Getting started is heavier

From the [setup](https://docs.aws.amazon.com/rosa/latest/userguide/set-up.html) and [getting started](https://docs.aws.amazon.com/rosa/latest/userguide/getting-started-hcp.html) pages, before the first cluster you need to:

- **enable ROSA** in the AWS console. It's billed through AWS Marketplace, and the console checks Marketplace permissions, service quotas and a load balancer service-linked role;
- download the `rosa` and `oc` CLIs from the Red Hat Hybrid Cloud Console;
- create account-wide IAM roles, an OIDC configuration and operator roles with the `rosa` CLI;
- bring a VPC with **at least one public and one private subnet per Availability Zone**, tagged for load balancers. The documented example uses a NAT gateway for outbound traffic.

An EKS cluster with Auto Mode needs an AWS account and subnets; see [the EKS lab](/eks/auto-mode-first-deployment/).

## When ROSA is worth it

AWS positions ROSA for teams **already using OpenShift**, usually on premises: it "provides a familiar API surface and keeps the deployment toolchain the same", and is described as "an on-ramp for cloud migration" ([FAQ](https://aws.amazon.com/rosa/faqs/)). Red Hat adds a hybrid-cloud argument: the same platform on premises and on AWS.

| ROSA is usually worth its fees when… | EKS is usually the better fit when… |
|---|---|
| Your teams and pipelines already use OpenShift | You're starting fresh on Kubernetes |
| You run OpenShift on premises and want the same platform on AWS | You want only upstream Kubernetes and pick your own add-ons |
| You want Red Hat SREs operating the platform layer and a 99.95% SLA | A platform team is happy to own the add-ons and upgrades |
| You value the integrated developer console, builds, and operator-installed pipelines/GitOps | Cost per vCPU matters at scale |

If you don't need Kubernetes at all, the [decision guide](/architecture/choosing-a-service/) compares the other services too.

## Next

- [Architecture: HCP vs. Classic](/rosa/architecture-hcp/): Hosted Control Planes vs Classic 9-node minimum, STS IAM operator roles, and cost reconciliation.
- [Security Context Constraints](/rosa/security-context-constraints/): why an image that runs on EKS can be refused on OpenShift.
