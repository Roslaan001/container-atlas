---
title: Scan language packages, not just the OS
description: Amazon ECR basic scanning only checks operating system packages. Your Python, Node.js or Java dependencies need Enhanced scanning. What AWS documents, and what we saw.
atlas:
  type: practice
  services: [ECR]
  status: draft
  last_reviewed: 2026-11-20
  level: beginner
  environment: aws
  aws_region: eu-west-2
  tested_with:
    - Amazon ECR private repository with basic scan on push
  competencies:
    - foundations.images.layers
    - security.images.scan
  references:
    - title: Scan images for software vulnerabilities in Amazon ECR (AWS documentation)
      url: https://docs.aws.amazon.com/AmazonECR/latest/userguide/image-scanning.html
    - title: Security Hub CSPM controls for Amazon ECR (ECR.1)
      url: https://docs.aws.amazon.com/securityhub/latest/userguide/ecr-controls.html
  known_limitations:
    - We tested basic scanning only. Enhanced scanning uses Amazon Inspector, which has its own pricing; we haven't run it for this page. The AWS guidance was checked against the AWS page on the date above. The page stays in draft until a second person reviews it.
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
