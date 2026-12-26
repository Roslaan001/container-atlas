---
title: Read YAML, JSON and environment configuration
description: Understand two common data formats and configure processes without confusing environment variables with secret storage.
sidebar:
  order: 15
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: beginner
  environment: conceptual
  competencies: [foundations.developer.configuration]
  references:
    - title: YAML 1.2.2 specification
      url: https://yaml.org/spec/1.2.2/
    - title: RFC 8259 — The JSON Data Interchange Format
      url: https://www.rfc-editor.org/rfc/rfc8259
    - title: Twelve-Factor App — Config
      url: https://12factor.net/config
    - title: OWASP Secrets Management Cheat Sheet
      url: https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html
  known_limitations:
    - YAML parsers may support different schemas or extensions; validate files with the same tool that will consume them.
---

## Learning objectives

- Read basic mappings, lists and strings in YAML and JSON.
- Explain that environment variables are process inputs, not a secure vault by themselves.
- Keep deploy-specific configuration separate from application code without committing credentials.

## YAML and JSON

Both formats represent structured data. In block-style YAML, spaces show nesting and `-` starts a list item. YAML forbids tabs in indentation. In the example below, `service` contains a name, a numeric port and a list of feature names.

```yaml
service:
  name: catalog
  port: 8080
  features:
    - search
    - health
```

The same data in JSON uses braces for objects, brackets for arrays and double quotes around property names and strings.

```json
{
  "service": {
    "name": "catalog",
    "port": 8080,
    "features": ["search", "health"]
  }
}
```

A parser can accept both files even if the application rejects their values. For example, `"8080"` is a valid string in either format, but the application may require the port to be a number.

## Environment and application configuration

A process receives environment variables as text when it starts. Its parent process or a container runtime can supply them. An application that reads `PORT=8080` must parse the string `8080` and validate the result. When both a config file and an environment variable set a port, the application decides which value takes precedence.

Keep deployment-specific settings outside source code. Store credentials in a secret manager and grant access only to the workloads that need them. If a platform injects a secret as an environment variable, process inspection, crash dumps or application logs can expose it. Avoid putting secrets in shell commands or printing them in startup errors.

## Troubleshooting and exercise

- YAML indentation changes structure; inspect the parsed structure rather than guessing.
- Strings that resemble booleans, dates or numbers may be parsed differently by YAML versions and libraries. Quote values when a string is intended and validate with the application parser.
- Parse boolean settings explicitly. The text `false` is a non-empty string and may be treated as true by a generic truthiness check.

Exercise: change the port to `9090` and add `metrics` to the feature list in both examples. Use a parser or editor to confirm that both files produce the same structure and that the port is a number. Then quote the port in YAML and inspect how its parsed type changes. If your service also reads `PORT`, decide which value should win when the file and environment disagree. Also explain why a secret should not be committed in either file or treated as encrypted just because it is passed as an environment variable.

Next: [understand applications and REST APIs](/foundations/applications-and-rest-apis/).
