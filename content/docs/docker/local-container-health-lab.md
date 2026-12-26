---
title: "Lab: diagnose a local container health check"
description: Build a small container, investigate an unhealthy status using runtime evidence, fix the health check and verify recovery.
sidebar:
  order: 8
atlas:
  type: lab
  status: locally-tested
  last_reviewed: 2026-12-13
  level: beginner
  environment: local
  tested_with:
    - Docker CLI 29.10.0 with Podman 6.2.1 through its Docker-compatible API on Fedora Linux 45 x86_64
    - Node.js v22.24.0 in the node:22-alpine image
  verified_by:
    - Roslaan001
  execution_evidence:
    - path: evidence/foundational-local-exercises/2026-12-24.md
      date: 2026-12-24
  competencies:
    - docker.build.images
    - docker.run.diagnose
  references:
    - title: Dockerfile HEALTHCHECK reference
      url: https://docs.docker.com/reference/dockerfile/#healthcheck
    - title: Docker container inspect reference
      url: https://docs.docker.com/reference/cli/docker/container/inspect/
    - title: Docker container run reference
      url: https://docs.docker.com/reference/cli/docker/container/run/
    - title: Finch building images
      url: https://runfinch.com/docs/getting-started/building-images/
    - title: Finch running containers
      url: https://runfinch.com/docs/getting-started/running-containers/
    - title: Finch inspect reference
      url: https://runfinch.com/docs/cli-reference/finch_inspect/
    - title: Finch releases
      url: https://github.com/runfinch/finch/releases
  known_limitations:
    - The sample uses the Node.js 22 Alpine image tag, so the base image contents can change over time.
    - The recorded run used the Docker CLI with Podman as the container engine, covering the image health probe and the app's loopback HTTP response; it did not test native Docker Engine directly, ECS, Kubernetes or a load balancer health check.
    - Finch health-check support and inspection are documented, but this exercise has not been run with Finch; use Finch 1.14 or newer and verify the reported state on your installation.
  lab:
    tier: local
    duration_minutes: 20
    prerequisites:
      - Docker Engine with the Docker CLI, or Finch 1.14 or newer installed and running
      - On macOS or Windows, Finch initialized with finch vm init
      - Network access to pull node:22-alpine on the first build
      - curl and a terminal with shell commands
    permissions: []
    resources:
      - A local container image based on node:22-alpine
      - One short-lived local container, published on 127.0.0.1:18080
    cleanup:
      automated: true
      verify_command: ./verify-cleanup.sh
---

Build and run a tiny HTTP service, then investigate why the container runtime reports it as unhealthy even though the application responds. Collect evidence before changing the configuration, correct the health check, and confirm recovery.

This exercise uses only your local container engine. It works with Docker or [Finch](https://runfinch.com/), AWS's open-source container development client. Finch uses containerd and BuildKit for local container management and image builds; it is not an AWS managed runtime. Cloud cost is **US$0**; your machine uses local CPU, memory and disk, and the first build downloads the Node.js base image. No AWS account or credentials are needed.

**Learning objectives**

- Build a container image from a small Dockerfile and identify the build context.
- Distinguish process state, application response and container health status.
- Use logs and health-check inspection output to support a diagnosis.
- Make one targeted change, rebuild, verify the result and clean up.

**Expected evidence**

- The runtime's inspected health status before and after the remediation.
- The health-check output that shows the failed request and response code.
- A brief explanation of why the app could answer a request while Docker marked it unhealthy.
- The successful application response and the exact change that restored healthy status.

## Before you start

Download the [lab source files](/lab-files/docker-health-check.tar.gz), or use `labs/docker-health-check/` from a repository checkout. Extract the archive, then change into the `docker-health-check` directory. With Finch, initialize its VM on macOS or Windows with `finch vm init` and confirm `finch ps --all` works before starting.

Use these names unless they conflict with something you own. Check whether the container name, image tags or local port are already in use:

```sh
export CONTAINER_CLI=docker # use finch to select Finch
"$CONTAINER_CLI" ps --all --filter name=atlas-health-check-lab
"$CONTAINER_CLI" images atlas-health-check
```

If any resource name conflicts, choose unique names and set the matching variables below before building. Port `18080` must also be available; if not, choose another loopback port and use it consistently. Do not remove a container or image you did not create for this exercise.

```sh
export LAB_CONTAINER=atlas-health-check-lab
export LAB_IMAGE_BROKEN=atlas-health-check:broken
export LAB_IMAGE_FIXED=atlas-health-check:fixed
```

The build and run commands below are the same for both CLIs. Finch's main commands intentionally follow the familiar `build`, `run`, `ps` and `logs` pattern.

## Investigate the failure

Build and start the supplied application. Port publishing is bound to loopback, so it is not exposed on the host's network interfaces.

```sh
"$CONTAINER_CLI" build -t "$LAB_IMAGE_BROKEN" .
"$CONTAINER_CLI" run -d --name "$LAB_CONTAINER" \
  --publish 127.0.0.1:18080:8080 "$LAB_IMAGE_BROKEN"
```

First check whether the application responds:

```sh
curl --include http://127.0.0.1:18080/health
```

Then inspect the container health state and the recent health-check results. Use the matching inspect command for your CLI:

```sh
# Docker
docker inspect --format '{{.State.Status}} / {{.State.Health.Status}}' "$LAB_CONTAINER"
docker inspect --format '{{range .State.Health.Log}}{{.ExitCode}} {{.Output}}{{end}}' "$LAB_CONTAINER"
```

```sh
# Finch
finch inspect --type container --format '{{.State.Status}} / {{.State.Health.Status}}' "$LAB_CONTAINER"
finch inspect --type container --format '{{range .State.Health.Log}}{{.ExitCode}} {{.Output}}{{end}}' "$LAB_CONTAINER"
```

For either runtime, read the application log with `"$CONTAINER_CLI" logs --timestamps "$LAB_CONTAINER"`. Finch's `inspect` uses Docker-compatible output by default; the explicit `--type container` selects the container object.

The health status may be `starting` immediately after launch. Allow a few seconds for the configured checks to run, then repeat the inspect commands. Record what the app returned, what the health check requested, and how those observations relate. Avoid editing the image until you can explain the discrepancy.

## Remediate and verify

Make the smallest change to `Dockerfile` that aligns the health check with the endpoint actually served by the application. Keep the health check inside the image, preserve the non-root user, and do not add tools or privileges the check does not need.

Stop and remove only the container created above, then rebuild and run the corrected image:

```sh
"$CONTAINER_CLI" rm -f "$LAB_CONTAINER"
"$CONTAINER_CLI" build -t "$LAB_IMAGE_FIXED" .
"$CONTAINER_CLI" run -d --name "$LAB_CONTAINER" \
  --publish 127.0.0.1:18080:8080 "$LAB_IMAGE_FIXED"
```

After the check has run, verify both the runtime health status and the application response:

```sh
# Docker
docker inspect --format '{{.State.Status}} / {{.State.Health.Status}}' "$LAB_CONTAINER"
```

```sh
# Finch
finch inspect --type container --format '{{.State.Status}} / {{.State.Health.Status}}' "$LAB_CONTAINER"
```

For either runtime, verify the application response:

```sh
curl --include http://127.0.0.1:18080/health
```

The process should remain running, the selected runtime should report `healthy`, and the application should return HTTP `200`. Explain why an unhealthy container health status does not itself restart the container.

## Acceptance criteria

- The learner can build the supplied image and identify which files are in its build context.
- The learner captures evidence of the initial health-check failure before changing the Dockerfile.
- The learner explains the difference between the app's response and the container health status.
- The learner corrects the check without changing the application's health endpoint or running as root.
- The rebuilt container reaches `healthy`, returns HTTP `200`, and is then removed.
- The learner records the root cause, evidence, remediation and verification result.

## Troubleshooting

- **The CLI cannot reach its runtime:** start Docker Engine, or for Finch on macOS/Windows run `finch vm start` and check `finch vm status`. This lab does not need privileged containers.
- **Finch reports no health status:** confirm Finch is version 1.14 or newer and inspect with `finch inspect --type container`. Finch health behavior has not been exercised as part of this lab's verification yet.
- **The image pull fails:** check network and registry access, then retry the build. The base image is hosted on Docker Hub.
- **The host port is in use:** choose a different host port, keep the container port `8080`, and use the new port for both `--publish` and `curl`.
- **The app is unreachable:** check `"$CONTAINER_CLI" ps`, `"$CONTAINER_CLI" logs`, and the published port. The server must listen on `0.0.0.0` inside the container.
- **Health stays `starting`:** wait a few seconds and inspect `.State.Health.Log` again. A health check only runs while the container process is running.

## Clean up

Remove the lab container and the two images created by this exercise. The script checks the lab label before deleting anything, and stops if a matching name belongs to another image or container. Set `CONTAINER_CLI=finch` if you used Finch:

```sh
CONTAINER_CLI="$CONTAINER_CLI" ./cleanup.sh
```

Verify that the lab container and its two images are gone:

```sh
CONTAINER_CLI="$CONTAINER_CLI" ./verify-cleanup.sh
```

The first build downloads `node:22-alpine`, which may remain in the local cache. Remove that base image only if no other local image depends on it and you no longer need it.

## Solution walkthrough

<details>
<summary>Open after collecting your evidence</summary>

The app serves `GET /health`, while the Dockerfile's health command requests `/ready`. The app therefore responds with `404` to the health check but `200` to the direct `/health` request. The process is running, yet Docker reports it as unhealthy because the check tests the wrong route. Changing `/ready` to `/health`, rebuilding and starting a new container makes the health command test the endpoint the app actually serves.

</details>
