# Security Policy

This policy covers security reports for Container Atlas and its educational infrastructure. The repository currently has one listed maintainer; response times depend on availability and are not guaranteed.

## Supported Components

Security updates and fixes are applied to the active `main` branch.

| Component | Supported | Notes |
|---|---|---|
| Container Atlas Website (`apps/website`) | :white_check_mark: | Static site published via Cloudflare |
| Sandbox Broker (`apps/sandbox-broker`) | :white_check_mark: | Cloudflare Worker managing sandbox sessions |
| Sandbox AWS Infrastructure (`sandbox/infra`) | :white_check_mark: | Service control policies, SCPs, baseline templates |
| Lab Verification & Cleanup Scripts (`labs/`, `evidence/`) | :white_check_mark: | CloudFormation templates and cleanup automation |

## Reporting a Vulnerability

**Please do not report security vulnerabilities through public GitHub issues, pull requests, or discussions.**

Instead, please report security issues through one of the following private channels:

1. **GitHub Private Vulnerability Reporting:**
   If private vulnerability reporting is enabled for this repository, submit a report through [GitHub Security Advisories](https://github.com/Roslaan001/container-atlas/security/advisories/new).

2. **GitHub Support:**
   If private vulnerability reporting is unavailable, use [GitHub's security and abuse reporting options](https://support.github.com/contact) rather than posting details publicly.

### Information to Include in Your Report

Include the following details when available:

- A clear description of the vulnerability and its potential impact.
- The affected component, file, or CloudFormation template.
- Step-by-step instructions or a minimal proof of concept (PoC) demonstrating how to reproduce the issue.
- Any suggested mitigations or remediation steps, if known.

## Response Timelines

Reports are reviewed as soon as the maintainer is available. For validated issues, remediation and disclosure timing will be coordinated with the reporter where practical.

## Scope & Safe Harbor

We consider security research conducted under this policy to be authorized. We ask that researchers:

- Make a good-faith effort to avoid privacy violations, destruction of data, and interruption or degradation of services.
- Never attempt to access or modify data belonging to other learners or AWS accounts.
- Do not exploit a security issue beyond what is necessary to prove the vulnerability.
- Allow reasonable time for remediation before any public disclosure.
