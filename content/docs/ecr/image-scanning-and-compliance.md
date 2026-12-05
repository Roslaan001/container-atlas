---
title: "Amazon ECR vulnerability scanning & compliance: Basic vs. Enhanced (Inspector v2) and EventBridge gating"
description: Complete guide to vulnerability scanning in Amazon Elastic Container Registry (ECR). Compare Basic scanning against Enhanced scanning with Amazon Inspector v2, understand language package vulnerability coverage, and automate CI/CD pipeline gating via Amazon EventBridge.
sidebar:
  order: 5
  label: "Scanning & Compliance"
atlas:
  type: lesson
  status: locally-tested
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-23
  level: intermediate
  environment: local
  services: [ECR]
  tested_with:
    - AWS CLI 2.41.2
    - Amazon Inspector v2
    - Amazon EventBridge
  competencies:
    - ecr.security.enhanced-scanning
    - security.images.scan
  references:
    - title: Image scanning in Amazon ECR
      url: https://docs.aws.amazon.com/AmazonECR/latest/userguide/image-scanning.html
    - title: Enhanced scanning with Amazon Inspector
      url: https://docs.aws.amazon.com/AmazonECR/latest/userguide/image-scanning-enhanced.html
    - title: Amazon ECR scanning events in EventBridge
      url: https://docs.aws.amazon.com/AmazonECR/latest/userguide/ecr-eventbridge.html
---

Container images are susceptible to vulnerabilities at two distinct layers:
1. **Operating System Packages**: System-level RPM, Debian, or Alpine packages (e.g., `openssl`, `glibc`, `curl`).
2. **Application Programming Language Packages**: Third-party runtime dependencies pulled via package managers (e.g., Python `pip`, Node.js `npm`, Java Maven/Gradle `jar`, Go `modules`, Ruby `gem`).

Securing your container supply chain requires selecting the appropriate ECR scanning tier and automating deployment gates.

---

## 1. Basic Scanning vs. Enhanced Scanning (Amazon Inspector v2)

Amazon ECR offers two scanning tiers configured at the registry level:

```mermaid
flowchart TD
    Push["Container Image Pushed to ECR"] --> Choice{"Registry Scanning Configuration"}
    Choice -->|Basic Scanning| Basic["AWS-Native Basic Scanning Engine"]
    Choice -->|Enhanced Scanning| Enh["Enhanced Scanning Engine (Amazon Inspector v2)"]

    Basic --> ScanOS["Scans OS Packages Only (Debian, Alpine, RHEL)"]
    Basic --> Once["Scan on Push or Manual Trigger (Point in time)"]
    Basic --> Free["Included with ECR at $0 additional charge"]

    Enh --> ScanAll["Scans OS Packages AND Language Dependencies (npm, pip, jar, go)"]
    Enh --> Continuous["Continuous Scanning (Re-scans as new CVEs are published)"]
    Enh --> Cost["US$0.09 per initial scan + US$0.01/month per active image"]
```

| Dimension | Basic Scanning (AWS-Native) | Enhanced Scanning (Inspector v2) |
| :--- | :--- | :--- |
| **Engine** | **AWS-native Basic scanning engine** (AWS completed deprecation of the legacy Clair engine on February 2, 2026) | **Amazon Inspector v2** with AWS threat intelligence feeds |
| **Scope of Detection** | **Operating System packages only** (RPM, Debian, Alpine Linux distribution CVEs) | **OS packages AND language libraries** (Python `pip`, Node.js `npm`, Java `jar`, Go `modules`, Ruby `gem`, Rust `crates`) |
| **Cadence** | Scan on push, or manual API trigger (`start-image-scan`) | **Continuous scanning** (`CONTINUOUS_SCAN`) or scan-on-push (`SCAN_ON_PUSH`) |
| **Scan Frequency Limit** | Up to once per 24 hours per image | Continuous real-time re-evaluation whenever new CVEs are published |
| **Pricing** | **Included free of charge** with Amazon ECR | **US$0.09 per initial scan** + **US$0.01/month** continuous monitoring fee per active image |
| **EventBridge Source** | `aws.ecr` (`detail-type: "ECR Image Scan"`) | Both `aws.ecr` (`"ECR Image Scan"`) and native `aws.inspector2` (`"Inspector2 Finding"`) |
| **Primary APIs** | `describe-image-scan-findings`, `start-image-scan` | `describe-image-scan-findings` plus `inspector2 list-findings`, `list-coverage` |
| **Risk Metrics** | Standard CVSS v3 base severity | CVSS v3 plus **Exploit Prediction Scoring System (EPSS)** probabilities and known exploit flags |

> [!NOTE] Completion of Clair Deprecation (February 2, 2026)
> Early versions of ECR Basic scanning utilized the open-source Clair v2 scanner. AWS migrated Basic scanning to an in-house AWS-native CVE scanning engine and completed the full deprecation of Clair on February 2, 2026. While the underlying engine was upgraded to improve stability and distribution coverage, Basic scanning remains strictly limited to operating system package scanning.

> [!WARNING] The Blind Spot of Basic Scanning
> If a developer pushes a Python container using an official base image (`python:3.13-slim`), Basic scanning reports **0 Critical / 0 High vulnerabilities** because the underlying Debian OS packages are patched. However, if the application's `requirements.txt` bundles a compromised, vulnerable version of `requests` or `urllib3`, **Basic scanning will completely miss it**. Enhanced scanning detects vulnerabilities in both layers.

---

## 2. Enabling Enhanced Continuous Scanning

Configure your registry to use Enhanced Scanning across all repositories:

```bash
aws ecr put-registry-scanning-configuration \
  --scan-type ENHANCED \
  --rules '[
    {
      "rules": [
        {
          "repositoryFilters": [
            {
              "filter": "*",
              "filterType": "WILDCARD"
            }
          ],
          "scanFrequency": "CONTINUOUS_SCAN"
        }
      ]
    }
  ]'
```

### Scan Frequencies Supported:
- `CONTINUOUS_SCAN`: Automatically rescans images whenever the National Vulnerability Database (NVD) publishes new CVEs.
- `SCAN_ON_PUSH`: Scans once upon upload without subsequent automated rescans.

---

## 3. Automated Pipeline Gating via Amazon EventBridge

To prevent container images with **Critical or High vulnerabilities** from reaching production environments, integrate ECR scan events with **Amazon EventBridge**.

### EventBridge Event Patterns: Basic vs. Enhanced

Amazon ECR and Amazon Inspector emit distinct EventBridge events depending on the scanning tier:

1. **ECR Scan Completion Event (Basic and Enhanced compatibility):**
```json
{
  "source": ["aws.ecr"],
  "detail-type": ["ECR Image Scan"],
  "detail": {
    "repository-name": ["production-api"],
    "scan-status": ["COMPLETE"],
    "finding-severity-counts": {
      "CRITICAL": 1
    }
  }
}
```

2. **Native Amazon Inspector Finding Event (Enhanced continuous scanning):**
When continuous scanning detects a newly disclosed CVE affecting an existing image, Amazon Inspector emits an event directly:
```json
{
  "source": ["aws.inspector2"],
  "detail-type": ["Inspector2 Finding"],
  "detail": {
    "severity": ["CRITICAL"],
    "status": ["ACTIVE"],
    "resources": [
      {
        "type": "AWS_ECR_CONTAINER_IMAGE",
        "id": "arn:aws:ecr:eu-west-2:111122223333:repository/production-api/sha256:abcd..."
      }
    ]
  }
}
```

### Architectural Gate Flow
```mermaid
sequenceDiagram
    autonumber
    participant CI as CI/CD Pipeline (GitHub Actions / GitLab)
    participant ECR as Amazon ECR
    participant EB as Amazon EventBridge
    participant Lambda as Gatekeeper Lambda
    participant Deploy as ECS / EKS Deployment

    CI->>ECR: Push image: 111122223333.dkr.ecr...:v1.2.0
    ECR->>ECR: Run Amazon Inspector v2 Scan
    ECR->>EB: Emit "ECR Image Scan" Event
    EB->>Lambda: Trigger Gatekeeper Function
    alt finding-severity-counts.CRITICAL > 0
        Lambda->>CI: Fail deployment webhook & Post Alert
        Note over Deploy: Deployment Blocked
    else 0 Critical Vulnerabilities
        Lambda->>Deploy: Authorize CD Rollout
        Deploy->>ECR: Pull and run container
    end
```

### Automated CLI Vulnerability Verification
During deployment in CI pipelines, query the scan findings before updating your ECS service or Kubernetes deployment:

```bash
# Query critical and high findings:
FINDINGS=$(aws ecr describe-image-scan-findings \
  --repository-name payment-service \
  --image-id imageTag=v1.2.0 \
  --query "imageScanFindings.findingSeverityCounts" \
  --output json)

CRITICAL=$(echo "$FINDINGS" | jq -r '.CRITICAL // 0')
HIGH=$(echo "$FINDINGS" | jq -r '.HIGH // 0')

if [ "$CRITICAL" -gt 0 ]; then
  echo "ERROR: Image contains $CRITICAL CRITICAL vulnerabilities. Halting deployment!"
  exit 1
fi
```

---

## 4. Image Signing and Integrity with AWS Signer & Notation

To guarantee that only verified, unaltered images run in your clusters, integrate **AWS Signer** with **Notation** (OCI signature specifications):

1. **Sign**: After automated vulnerability scans pass in CI, the build runner calls AWS Signer to cryptographically sign the ECR image digest.
2. **Store**: The detached signature is stored directly alongside the image manifest inside ECR as an OCI artifact.
3. **Verify**: Admission controllers on EKS (Kyverno or OPA Gatekeeper) verify the signature against your AWS Signer signing profile before admitting the pod onto worker nodes.
