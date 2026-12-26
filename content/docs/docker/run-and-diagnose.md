---
title: Run and diagnose Docker containers
description: Configure a container process and use status, logs, inspect, health checks and limits to find failures.
sidebar:
  order: 3
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: beginner
  environment: conceptual
  competencies: [docker.run.diagnose]
  references:
    - title: Docker run reference
      url: https://docs.docker.com/reference/cli/docker/container/run/
    - title: Docker port publishing and mapping
      url: https://docs.docker.com/engine/network/port-publishing/
    - title: Docker restart policies
      url: https://docs.docker.com/engine/containers/start-containers-automatically/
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

Use a local Docker Engine 28.0.0 or newer for the loopback-only example (28.0.0 hardened loopback-published ports against access from neighboring hosts on the same network). Start from an app image such as `catalog:dev` from [the build lesson](/docker/build-and-image-design/). The app must listen on `0.0.0.0:8080` inside the container and serve an HTTP endpoint. If the name `web-test` or host port `8080` is taken, choose an unused name or port and use it consistently.

```sh
docker run --detach --name web-test --env PORT=8080 --publish 127.0.0.1:8080:8080 catalog:dev
docker ps -a
docker logs --timestamps web-test
docker inspect --format '{{json .State}}' web-test
curl --include --max-time 5 http://127.0.0.1:8080/
```

After `docker run` succeeds, use the remaining commands to inspect the container and test the application. Substitute an endpoint your app actually serves if it uses a different path. The first port in `--publish` is on the Docker host and the last is inside the container. `--env` supplies non-secret configuration. The application must read `PORT` for the setting to affect its listener.

`docker ps` shows the container state and can also report health for running containers with a health check. `docker logs` reads the process output written to stdout and stderr when the logging configuration supports it. `docker inspect` gives structured configuration and state. Select the fields you need and redact sensitive values before sharing output.

## Health and resource controls

A Dockerfile `HEALTHCHECK` runs a probe inside the container. Health starts as `starting`, becomes `healthy` after a successful probe and becomes `unhealthy` after the configured number of consecutive failures. Allow for app startup when designing the probe. A standalone Docker container can keep running after its health status becomes `unhealthy`. A restart policy such as `on-failure` responds to the main process exiting with a nonzero code. An orchestrator can react to container health separately.

`--memory` and `--cpus` request resource constraints supported by the runtime/host. Memory limits can lead to an out-of-memory kill; CPU limits can throttle. These limits cap resource use. Available controls depend on the host and Docker configuration.

## Troubleshooting sequence

1. Check exit status and `docker ps -a`.
2. Read timestamped logs and the configured entrypoint/command.
3. Inspect environment, mounts, port bindings, health state and exit metadata (redact secrets).
4. Check the host resource pressure and whether the process listens on the expected interface/port.
5. Change one hypothesis at a time and record evidence.

An immediate exit may mean the main process completed or failed. Check `.State.ExitCode` and `.State.OOMKilled` alongside the logs. For a running but unhealthy container, inspect the probe output for an incorrect command, endpoint or startup timing. If you override the entrypoint during troubleshooting, account for how the replacement process handles signals as PID 1.

## Exercise and security

After collecting the logs and state, stop and remove only the container you created. If it has already exited, skip the stop command.

```sh
docker stop web-test
docker rm web-test
```

Use the default isolation for this exercise—avoid `--privileged`, host PID/network modes, and mounting `/var/run/docker.sock`—and keep secrets out of environment dumps and support bundles.

For a guided investigation with a deliberately incorrect health-check path, complete the [local container health-check lab](/docker/local-container-health-lab/).

Next: [networking and service discovery](/docker/networking-and-service-discovery/).
