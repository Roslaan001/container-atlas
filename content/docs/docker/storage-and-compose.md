---
title: Docker storage and Compose
description: Compare the container writable layer, named volumes and bind mounts, then manage a small multi-service application with Compose.
sidebar:
  order: 5
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: beginner
  environment: conceptual
  competencies: [docker.storage.compose]
  references:
    - title: Docker storage
      url: https://docs.docker.com/engine/storage/
    - title: Volumes
      url: https://docs.docker.com/engine/storage/volumes/
    - title: Bind mounts
      url: https://docs.docker.com/engine/storage/bind-mounts/
    - title: Docker Compose overview
      url: https://docs.docker.com/compose/
  known_limitations:
    - Compose and mount behavior can differ between Docker Desktop and native Linux; review host paths and file-sharing configuration.
---

## Learning objectives

- Select a named volume or bind mount for a local development or persistence need.
- Explain what happens to writable container data when a container is removed.
- Start, inspect and stop a small multi-service Compose application.

## Where data lives

The image layers are read-only; each container also has a writable layer. Data in that layer is tied to the container lifecycle and is not the right place for important persistent state. A **named volume** is managed by Docker and survives container replacement. A **bind mount** maps a specific host path, useful for source-code development but tightly coupled to that host path and permissions.

Do not mount a host directory read-write unless the container needs that access. A read-only mount can reduce risk. Be careful with database data: backup, restore, permissions and consistency matter beyond choosing a volume.

## Compose example

```yaml
services:
  web:
    image: nginx:alpine
    ports:
      - "127.0.0.1:8080:80"
    depends_on:
      - api
  api:
    image: hashicorp/http-echo:1.0.0
    command: ["-text=hello"]
```

This illustrates two services and local port binding; it does not provide an application protocol or readiness contract between them. The `depends_on` short form expresses startup order, not necessarily that the dependency is healthy. A Compose file's schema and image behavior should be validated for the installed Compose version before relying on it.

Run `docker compose config` to render/validate configuration, `docker compose up -d` to start, and `docker compose ps`/`logs` to inspect. `docker compose down` removes project containers and network; adding `--volumes` deletes named volumes and their data, so never use it casually.

## Troubleshooting, security and exercise

- If a bind mount appears empty, check the host path, project working directory and desktop file-sharing permissions.
- If a service cannot resolve another by name, check that Compose placed both on a shared network.
- If startup order is not readiness, use application retries or a health-aware dependency supported by the Compose version.
- Do not commit real credentials in a Compose file; environment substitution can expose values through container inspection or rendered configuration.

Exercise: create a local static web page mounted read-only into a web server, expose it on loopback, verify persistence of a separate named volume in a disposable experiment, then remove only containers you intend. Record which cleanup option would erase data.

Next: [security and image optimisation](/docker/security-and-optimisation/).
