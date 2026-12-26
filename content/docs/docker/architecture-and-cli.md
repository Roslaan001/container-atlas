---
title: Docker architecture and CLI
description: Understand the Docker client, Engine API, daemon and the lifecycle of a local container.
sidebar:
  order: 1
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: beginner
  environment: conceptual
  competencies: [docker.architecture.cli]
  references:
    - title: Docker overview
      url: https://docs.docker.com/get-started/docker-overview/
    - title: Docker Engine
      url: https://docs.docker.com/engine/
    - title: Docker CLI reference
      url: https://docs.docker.com/reference/cli/docker/
  known_limitations:
    - Docker Desktop, rootless Docker and Linux Engine installations have different daemon and permission arrangements.
---

## Learning objectives

- Explain how the Docker CLI communicates with a Docker Engine.
- Distinguish an image from a container.
- Run, inspect, stop and remove a harmless test container.

## Client and Engine

The Docker CLI is a client. It sends requests through the Docker Engine API to an Engine daemon, which manages images, containers, networks and volumes. The daemon may run on the same machine or a remote context. Docker Desktop packages a managed environment on macOS and Windows; Linux installations commonly run the Engine directly. A CLI command can therefore affect a different daemon than the local laptop if the current context points elsewhere.

An **image** is an immutable template made from filesystem content and metadata. A **container** is a created runtime instance with writable state and process configuration. Removing a container does not necessarily remove its image or named volumes.

## Inspect before running

```sh
docker context show
docker version
docker image ls
docker ps -a
```

These inspect the selected context, client/Engine versions, local images and containers. Review the selected context before commands that create, stop or remove resources.

For a disposable example, a user can run `docker run --rm hello-world`. It downloads an image if needed, starts a short-lived container and removes the container on exit; it still uses network and local disk. This command is an example only and has not been run while authoring this lesson.

## Common mistakes, security and practice

- `docker ps` shows running containers; `docker ps -a` includes stopped ones.
- `docker run` creates a new container; `docker start` starts an existing one.
- A container being `Up` proves the main process exists, not that the application is healthy.
- Membership in the Docker socket group can grant host-level control. Treat Docker Engine access as privileged; do not mount the socket into an untrusted container.

Practice with an approved local Engine: inspect the context, run the test image, inspect the created container before it exits using a long-running harmless image, then stop it by ID. Avoid mounting host directories or using privileged mode.

Next: [build and design images](/docker/build-and-image-design/).
