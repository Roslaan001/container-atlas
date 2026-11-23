# Container Atlas Maintenance Policy

**Status:** Active Maintenance Mode  
**Effective Date:** 2026-11-23  
**Target Scope:** Complete (110 Competencies across 14 Domains, 120 Pages)

---

## 1. Project Status & Transition to Maintenance Mode

Container Atlas has completed its planned expansion and technical verification cycles. The project provides comprehensive, empirically tested coverage across container engineering on AWS, spanning:
- **Core Orchestration & Compute:** Amazon ECS (EC2 & Express Mode), Amazon EKS (Managed & Auto Mode), AWS Fargate, AWS Lambda Container Images, AWS Batch, AWS Elastic Beanstalk (Standard & Cluster), and Red Hat OpenShift Service on AWS (ROSA HCP & Classic).
- **Supporting Disciplines:** Amazon ECR, Foundations, Networking & Security Groups, Observability & Alarms, Container Security & Non-Root Execution, FinOps & Idle Costs, and Architecture Selection.

The project is now in **Maintenance Mode**. Its objective is long-term correctness, technical reliability, and operational accuracy rather than curriculum growth.

---

## 2. Maintenance Boundaries

To ensure sustainable operations and prevent scope creep, strict boundaries govern all future work:

### 2.1 Authorized Maintenance Work
The following contributions and maintenance activities are welcomed and authorized:
- **Upstream AWS Changes:** Updating documentation when AWS modifies service behavior, API parameters, quotas, runtimes, or architectural defaults.
- **Defect Remediation:** Correcting verified technical inaccuracies, mathematical discrepancies, or misleading explanations.
- **Link & Build Integrity:** Fixing broken internal or external references, navigation paths, or build toolchain failures.
- **Pricing & Quota Synchronization:** Refreshing price data (`content/pricing/prices.json` via `scripts/update-prices.mjs`) and updating AWS Service Quota identifiers.
- **Security & Dependency Maintenance:** Remedying vulnerabilities in dependencies, base container images, or code examples.
- **Clarity & Usability Improvements:** Clarifying existing explanations where readers or learners encounter genuine reproducibility barriers.
- **Empirical Discoveries:** Incorporating reproducible operational insights derived from real-world engineering failures.

### 2.2 Prohibited (Not Authorized)
The following activities are out of scope and will not be accepted:
- **New AWS Services:** Adding services outside the established core (e.g., AWS App Runner, Amazon Lightsail, ECS Anywhere, or third-party container engines).
- **New Competency Domains:** Creating new competency catalogs or expanding domain boundaries.
- **Curriculum Expansion for Volume:** Adding pages, lessons, or competencies solely to increase totals.
- **Speculative Features:** Developing tooling, UI components, or plugins without a documented problem.
- **Speculative AWS Experimentation:** Provisioning AWS cloud infrastructure without verified ambiguity in official documentation.
- **Cosmetic Rewrites:** Rewriting functional, technically accurate documentation solely for stylistic preference.
- **Evidence Inflation:** Promoting unverified or locally simulated behavior to AWS-verified status.

---

## 3. Evidence Protection & Technical Correction Protocol

Container Atlas relies on honest, verifiable trust metadata. Every technical claim is bound to one of five standardized evidence classifications:

| Classification | Definition | Required Metadata |
| :--- | :--- | :--- |
| **Documented** | Sourced directly from authoritative vendor documentation. | `atlas.status: reviewed`, official URL in `references`. |
| **Locally Tested** | Executed and reproduced on a local machine (e.g. Docker, Podman, KinD). | `atlas.status: locally-tested`, `tested_with`, `verified_by`. |
| **AWS Verified** | Executed on real AWS infrastructure in a customer account. | `atlas.status: aws-verified`, AWS Region, `tested_with`, `verified_by`. |
| **Performance Measured** | Quantitative latency, duration, or resource metrics empirically captured. | Methodology, raw log telemetry in `evidence/`. |
| **Failure Reproduced** | Negative testing verifying real error codes, state transitions, or alerts. | Incident log stream, reproduction harness in `evidence/`. |

### The 5-Step Technical Correction Protocol
Any modification correcting technical behavior must document:
1. **Original Claim:** The exact text, limit, or formula currently stated.
2. **Defect / Drift Reason:** Why the existing statement is incorrect, deprecated, or drifted.
3. **Authoritative Evidence:** Primary citations (official AWS docs, API changelog, or execution logs).
4. **Affected Documentation:** Exact markdown files and competency references modified.
5. **Verification Executed:** Automated test results, link validation, and build checks confirming the fix.

> [!CAUTION] Evidence Integrity Rule
> Never promote a claim from `documented` or `locally-tested` to `aws-verified` without empirical execution logs from AWS. If an experiment cannot be run, state the behavior as documented.

---

## 4. When Is an AWS Experiment Justified?

Live AWS experiments carry financial and operational risk. An experiment in AWS is justified **only** when all of the following criteria are met:
1. **Genuine Ambiguity:** Official AWS documentation is contradictory, silent, or measurably inaccurate regarding critical container behavior.
2. **Budget Pre-Approval:** The experiment is designed with a strict spending ceiling (typically < US$5.00).
3. **Automated Teardown:** A fully automated `cleanup.sh` and read-only `verify-cleanup.sh` are prepared *before* provisioning.
4. **Zero Orphaned Infrastructure:** All compute (EC2, ECS, EKS, Batch), network endpoints (ENIs, NAT Gateways, NLBs), and storage resources must be verified deleted immediately upon log capture.

Speculative benchmarking or running infrastructure for demonstration purposes is strictly forbidden.

---

## 5. Maintenance Automation & Quality Gates

The repository enforces automated quality gates on every commit and pull request via GitHub Actions:
- **`npm run check:content`**: Validates `atlas:` frontmatter schema, competency references, review window freshness, section linking, image constraints, and contributor attributions.
- **`npm test -w @container-atlas/website`**: Executes comprehensive unit tests, competency DAG validations, chooser synchronization, and technical regression tests (including ECR Clair deprecation and Lambda SnapStart container support).
- **`npm run build`**: Executes static compilation of all 120 HTML pages and Pagefind client-side search indexing.
- **`npm run check:links`**: Asserts 0 broken internal anchors, cross-links, or missing lab archives.
- **`npm run test:built -w @container-atlas/website`**: Verifies the production build output, learning path badge renderings, and Cloudflare Worker routing configurations.
- **Weekly Freshness Workflow (`freshness.yml`)**: Scans for pages past their review window (`--fail-on-stale`) and checks external documentation links via Lychee.

---

## 6. Issue & Contribution Handling

- **Bug Reports & Accuracy Issues:** Issues reporting changed AWS APIs, outdated pricing, or reproducible technical errors will be triaged and addressed promptly.
- **Feature Requests & Proposals:** New service proposals or curriculum expansion requests will be politely closed as out of scope under this maintenance policy.
- **Pull Requests:** All PRs must pass `npm run check` cleanly and adhere to the 5-Step Technical Correction Protocol.
