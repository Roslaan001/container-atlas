---
title: Scan language packages, not just the OS
description: Amazon ECR basic scanning only checks operating system packages. Your Python, Node.js or Java dependencies need Enhanced scanning. What AWS documents, and what we saw.
atlas:
  type: practice
  services: [ECR]
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: beginner
  environment: aws
  aws_region: eu-west-2
  tested_with:
    - Amazon ECR private repository with basic scan on push
    - Amazon ECR enhanced scanning with Amazon Inspector, scan on push, on 2026-11-21
  competencies:
    - foundations.images.layers
    - security.images.scan
  references:
    - title: Scan images for software vulnerabilities in Amazon ECR (AWS documentation)
      url: https://docs.aws.amazon.com/AmazonECR/latest/userguide/image-scanning.html
    - title: Security Hub CSPM controls for Amazon ECR (ECR.1)
      url: https://docs.aws.amazon.com/securityhub/latest/userguide/ecr-controls.html
  known_limitations:
    - Basic and enhanced scanning were compared on one image in eu-west-2 on 2026-11-21 (evidence/ecr-enhanced-scan in the repository). Inspector was turned on for ECR only, for that test, and turned off again afterwards. AWS scanning and Security Hub guidance was rechecked against current documentation on 2026-12-26.
  assessment:
    mode: practical
    objective: Interpret an ECR scan result in context and identify coverage gaps that a clean or unchanged finding count can hide.
    task: |
      In a sandbox repository you are authorized to inspect, select one image by digest and record its scan type, completion time, and operating-system and language-package coverage. Compare a Basic result with an Enhanced result if both are available; otherwise use the recorded evidence on this page and explain which result is observed versus reference evidence. Identify one finding and one important limitation. Do not turn on registry-wide Enhanced scanning or change registry configuration for this assessment.
    acceptance_criteria:
      - Record the exact repository, image digest, scan type, scan completion time, and tool/API used.
      - Distinguish operating-system findings from language dependency findings using the actual report fields.
      - Explain whether the scan result is complete and current enough for the decision, including scan configuration and package-data limitations.
      - State one release decision and the severity threshold or review policy that supports it; do not treat zero findings as proof of safety.
      - Keep account identifiers and any private repository names out of public evidence unless explicitly approved.
    evidence: command-output
    evaluation: self-assessed
---

## AWS guidance

From [Scan images for software vulnerabilities in Amazon ECR](https://docs.aws.amazon.com/AmazonECR/latest/userguide/image-scanning.html), Amazon ECR offers two kinds of scanning:

- **Basic scanning** uses the CVE database "to scan for operating system vulnerabilities". You can scan on push or manually.
- **Enhanced scanning** uses Amazon Inspector. Images "are scanned for both operating systems and programming language package vulnerabilities", on push and continuously as new vulnerabilities are published.

AWS Security Hub checks that scanning is configured at all with control **[ECR.1] "ECR private repositories should have image scanning configured"**. Configured isn't the same as covering what you ship.

## Evidence

In the [Lambda container image lab](/lambda/container-first-function/), we pushed two images to a repository with basic scan on push. Version 2 added pandas, numpy and their dependencies. Both scans reported **exactly the same findings**:

```json
{ "HIGH": 4, "MEDIUM": 6, "LOW": 1 }
```

All the HIGH findings were in the base image's operating system packages (`rpm`, `rpm-libs`). Nothing about the newly added Python packages appeared, because basic scanning didn't examine them. A team reading "no new findings" as "the new dependencies are clean" would be wrong.

### The same image, both ways

To see what basic scanning misses, we built one image on `python:3.13-slim` with three old Python packages that have published CVEs (`django==2.2`, `requests==2.19.1`, `urllib3==1.24.1`), and pushed it to a repository with basic scanning, then to one with enhanced scanning:

| | Basic scanning | Enhanced scanning (Amazon Inspector) |
|---|---|---|
| Findings | 34 | **96** |
| Severity | HIGH 11, MEDIUM 19, LOW 4 | **CRITICAL 6**, HIGH 34, MEDIUM 52, LOW 4 |
| Operating system packages | 34 (`glibc`, `openssl`, `zlib`, `gcc-14`, `dpkg`) | the same 34 |
| Python packages | **0** | **62**: `django` 44, `urllib3` 13, `requests` 5 |
| Time to results after the push | 18 s | about 2 minutes (61 findings after 65 s, all 96 by 136 s) |

Basic scanning gave the same answer it would have given without the Python packages. Every finding enhanced scanning added was in an application dependency, and they included the only CRITICAL ones.

Enhanced scanning costs money: Amazon Inspector charges per image scanned, and with continuous scanning it rescans images when new CVEs are published. To try it without scanning everything, a registry scanning rule can be limited to a repository name pattern, as we did with `atlas-scan-*`.

## How to apply

1. If your images contain application dependencies (most do), use **Enhanced scanning**, or another scanner that understands your language's packages, in CI.
2. Keep base images current: rebuild regularly to pick up patched operating system packages.
3. Gate releases on scan results with severity thresholds your team agrees on, rather than reading reports by hand.

## How to check

```bash
# Which scanning type the registry uses (BASIC or ENHANCED) and its rules
aws ecr get-registry-scanning-configuration
# Per-repository scan-on-push setting
aws ecr describe-repositories --query 'repositories[].[repositoryName,imageScanningConfiguration.scanOnPush]' --output table
```

## Trade-offs

Enhanced scanning is billed through Amazon Inspector, and continuous scanning surfaces new findings for images you haven't touched, which someone has to triage. Basic scanning is still useful for the operating system layer. Just don't treat it as covering the rest.
