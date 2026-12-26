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
    - title: Docker images and containers
      url: https://docs.docker.com/learn/content/what-is-a-container/
    - title: Docker Engine
      url: https://docs.docker.com/engine/
    - title: Docker CLI reference
      url: https://docs.docker.com/reference/cli/docker/
    - title: Docker contexts
      url: https://docs.docker.com/engine/manage-resources/contexts/
    - title: Docker Engine Linux post-installation and docker group access
      url: https://docs.docker.com/engine/install/linux-postinstall/
  known_limitations:
    - Docker Desktop, rootless Docker and Linux Engine installations have different daemon and permission arrangements.
---

## Learning objectives

- Explain how the Docker CLI communicates with a Docker Engine.
- Distinguish an image from a container.
- Run, inspect, stop and remove a harmless test container.

## Client and Engine

The Docker CLI sends requests through the Docker Engine API to the Docker daemon, which manages images, containers, networks and volumes. A context tells the CLI which daemon to contact. It can point to a local Engine, Docker Desktop's managed environment or a remote daemon. Installations of Docker Engine on Linux commonly run the daemon directly on the host.

An **image** is an immutable template made from filesystem layers and metadata. A **container** is an instance created from an image, with its own process configuration and a writable layer by default. Removing the container removes its writable layer. Its image and any named volumes can still be used by other containers.

## Inspect before running

```sh
docker context show
docker version
docker image ls
docker ps -a
```

These commands show the active context, client and server versions, and the images and containers on the selected daemon. Confirm that the daemon is your intended local Engine before creating or removing anything. Environment variables such as `DOCKER_CONTEXT` and `DOCKER_HOST` can change which daemon the CLI uses.

To practise the lifecycle on an approved local Engine in Linux-container mode, start a process that sleeps for two minutes. Docker pulls the image if it is absent, and `--detach` returns the ID while the process runs.

```sh
container_id=$(docker run --detach --init alpine:3.24 sleep 120)
docker container inspect --format '{{.State.Status}}' "$container_id"
docker stop "$container_id"
docker rm "$container_id"
```

Run the last three commands only after `docker run` succeeds and returns an ID. If the sleep finishes before you inspect the container, the state is `exited`. Skip the stop step for an exited container and remove it by ID. For a one-shot task, `docker run --rm hello-world` removes the container automatically after it exits.

## Common mistakes and security

- `docker ps` shows running containers; `docker ps -a` includes stopped ones.
- `docker run` creates a new container; `docker start` starts an existing one.
- Docker can display `Up` while the application is failing requests. Check the application or its configured health status.
- On Linux, access to the rootful Docker socket, including membership in the `docker` group, grants root-level privileges. Keep that socket out of untrusted containers, and avoid mounting host directories or using `--privileged` for ordinary exercises.

Next: [build and design images](/docker/build-and-image-design/).
