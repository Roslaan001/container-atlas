---
title: Read YAML, JSON and environment configuration
description: Understand two common data formats and configure processes without confusing environment variables with secret storage.
sidebar:
  order: 15
atlas:
  type: lesson
  status: draft
  last_reviewed: 2026-12-07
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
  known_limitations:
    - YAML parsers may support different schemas or extensions; validate files with the same tool that will consume them.
---

## Learning objectives

- Read basic mappings, lists and strings in YAML and JSON.
- Explain that environment variables are process inputs, not a secure vault by themselves.
- Keep deploy-specific configuration separate from application code without committing credentials.

## YAML and JSON

Both formats represent structured data. YAML uses indentation to show nesting; JSON uses braces, brackets and quoted property names. Indentation is meaningful in YAML, so spaces matter and tabs are generally not valid indentation.

```yaml
service:
  name: catalog
  port: 8080
  features:
    - search
    - health
```

The equivalent JSON is `{"service":{"name":"catalog","port":8080,"features":["search","health"]}}`. JSON strings and object keys use double quotes. Neither syntax defines what an application does with a value; the consuming program's schema and defaults matter.

## Environment and application configuration

An environment variable is inherited by a process from its parent environment. It is useful for deployment-specific values such as a port or feature mode, but it can be visible through process inspection, crash dumps, debug endpoints, shell history or logs. A variable called `PASSWORD` is not encrypted simply because it is in the environment. Use an appropriate secret manager and narrow access; inject secrets only at the point and time they are needed.

Avoid embedding environment-specific endpoints and credentials in source code. Validate required values at startup, define safe defaults only where appropriate, and produce clear errors without echoing secret contents.

## Troubleshooting and exercise

- YAML indentation changes structure; inspect the parsed structure rather than guessing.
- Strings that resemble booleans, dates or numbers may be parsed differently by YAML versions and libraries. Quote values when a string is intended and validate with the application parser.
- Environment variables are usually strings; applications must parse numbers and booleans and handle invalid values.

Exercise: add a `port` integer and two feature names to the YAML example. Convert it to JSON and use a local parser or editor validation. Explain why a credential should not be placed in either file in a public repository.

Next: [understand applications and REST APIs](/foundations/applications-and-rest-apis/).
