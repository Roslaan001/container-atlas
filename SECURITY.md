# Security Policy

Container Atlas takes the security of our platform, educational infrastructure, and user community seriously. This policy outlines how to report vulnerabilities and what you can expect in return.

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

1. **GitHub Private Vulnerability Reporting (Preferred):**  
   Submit a report via [GitHub Security Advisories](https://github.com/Roslaan001/container-atlas/security/advisories/new). This allows collaborative triage in a private workspace.

2. **Direct Security Contact:**  
   If you cannot use GitHub Advisories, contact the maintainers with vulnerability details via GitHub private channels.

### Information to Include in Your Report

To help us triage and resolve the issue quickly, please provide:

- A clear description of the vulnerability and its potential impact.
- The affected component, file, or CloudFormation template.
- Step-by-step instructions or a minimal proof of concept (PoC) demonstrating how to reproduce the issue.
- Any suggested mitigations or remediation steps, if known.

## Response Timelines

When you report a vulnerability:

- **Initial Response:** Within 48 hours, confirming receipt of your report.
- **Assessment & Triage:** Within 5 business days, confirming whether the vulnerability is validated and its assigned severity.
- **Fix & Disclosure:** We will work to release a fix promptly, coordinating public disclosure with the reporter once remediations are deployed.

## Scope & Safe Harbor

We consider security research conducted under this policy to be authorized. We ask that researchers:

- Make a good-faith effort to avoid privacy violations, destruction of data, and interruption or degradation of services.
- Never attempt to access or modify data belonging to other learners or AWS accounts.
- Do not exploit a security issue beyond what is necessary to prove the vulnerability.
- Allow reasonable time for remediation before any public disclosure.
