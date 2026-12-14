---
title: Run and diagnose Docker containers
description: Configure a container process and use status, logs, inspect, health checks and limits to find failures.
sidebar:
  order: 3
atlas:
  type: lesson
  status: draft
  last_reviewed: 2026-12-07
  level: beginner
  environment: conceptual
  competencies: [docker.run.diagnose]
  references:
    - title: Docker run reference
      url: https://docs.docker.com/reference/cli/docker/container/run/
    - title: Docker logging
      url: https://docs.docker.com/engine/logging/
    - title: Docker health checks
      url: https://docs.docker.com/reference/dockerfile/#healthcheck
    - title: Docker resource constraints
      url: https://docs.docker.com/engine/containers/resource_constraints/
  known_limitations:
    - Resource enforcement and health-check status vary with Engine configuration and operating system.
---

## Learning objectives

- Configure command, environment, port publication and restart behavior deliberately.
- Inspect process state and logs without guessing from a single status label.
- Explain health checks and CPU/memory constraints.

## Run and inspect

```sh
docker run --name web-test --env PORT=8080 --publish 127.0.0.1:8080:8080 catalog:dev
docker ps -a
docker logs --timestamps web-test
docker inspect web-test
```

The run example binds the published host port to loopback so it is not exposed on every host interface; use it only for a local app that listens on the container's port 8080. `--env` passes non-secret configuration. The command runs in the foreground; Ctrl-C requests stop. Exact output depends on the image and Engine.

`docker ps` status describes runtime state. `docker logs` reads the configured stdout/stderr log stream, subject to the logging driver. `docker inspect` gives structured configuration and state, but can include environment values; redact it before sharing.

## Health and resource controls

A Dockerfile `HEALTHCHECK` can mark a container healthy, starting or unhealthy based on a command and timing. It does not restart an unhealthy process on its own in all deployment contexts; an orchestrator may react to health state. Design checks to test the intended property and allow for startup time.

`--memory` and `--cpus` request resource constraints supported by the runtime/host. Memory limits can lead to an out-of-memory kill; CPU limits can throttle. A limit is not a reservation, and host kernel behavior matters. Do not use low limits on a shared or important workload without understanding impact.

## Troubleshooting sequence

1. Check exit status and `docker ps -a`.
2. Read timestamped logs and the configured entrypoint/command.
3. Inspect environment, mounts, port bindings, health state and exit metadata (redact secrets).
4. Check the host resource pressure and whether the process listens on the expected interface/port.
5. Change one hypothesis at a time and record evidence.

An immediate exit may mean the main process completed or failed. A container that is `Up` but unhealthy may have a failed health command, wrong path or startup timing. Do not use a shell as a replacement for the intended process in production without understanding signal and PID 1 behavior.

## Exercise and security

Run an application locally with loopback-only port publication, inspect its logs and health status, then stop and remove the container. Avoid `--privileged`, host PID/network modes and mounting `/var/run/docker.sock`. Keep secrets out of environment dumps and support bundles.

For a guided investigation with a deliberately incorrect health-check path, complete the [local container health-check lab](/docker/local-container-health-lab/).

Next: [networking and service discovery](/docker/networking-and-service-discovery/).
