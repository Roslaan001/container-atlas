---
title: "Lab: diagnose a local container health check"
description: Build a small container, investigate an unhealthy status using runtime evidence, fix the health check and verify recovery.
sidebar:
  order: 8
atlas:
  type: lab
  status: draft
  last_reviewed: 2026-12-13
  level: beginner
  environment: local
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
  known_limitations:
    - The sample uses the Node.js 22 Alpine image tag, so the base image contents can change over time.
    - This exercise demonstrates Docker Engine health state locally; it does not test ECS, Kubernetes or a load balancer health check.
  lab:
    tier: local
    duration_minutes: 20
    prerequisites:
      - Docker Engine with the Docker CLI, a running local daemon, and permission to use it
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

Build and run a tiny HTTP service, then investigate why Docker reports it as unhealthy even though the application responds. Collect evidence before changing the configuration, correct the health check, and confirm recovery.

This exercise uses only your local container engine. Cloud cost is **US$0**; your machine uses local CPU, memory and disk, and the first build downloads the Node.js base image. No AWS account or credentials are needed.

**Learning objectives**

- Build a container image from a small Dockerfile and identify the build context.
- Distinguish process state, application response and container health status.
- Use logs and health-check inspection output to support a diagnosis.
- Make one targeted change, rebuild, verify the result and clean up.

**Expected evidence**

- The `docker inspect` health status before and after the remediation.
- The health-check output that shows the failed request and response code.
- A brief explanation of why the app could answer a request while Docker marked it unhealthy.
- The successful application response and the exact change that restored healthy status.

## Before you start

Download the [lab source files](/lab-files/docker-health-check.tar.gz), or use `labs/docker-health-check/` from a repository checkout. Extract the archive, then change into the `docker-health-check` directory.

Use these names unless they conflict with something you own. Check whether the container name, image tags or local port are already in use:

```sh
docker ps -a --filter name=^/atlas-health-check-lab$
docker image ls atlas-health-check
```

If any resource name conflicts, choose unique names and set the matching variables below before building. Port `18080` must also be available; if not, choose another loopback port and use it consistently. Do not remove a container or image you did not create for this exercise.

```sh
export LAB_CONTAINER=atlas-health-check-lab
export LAB_IMAGE_BROKEN=atlas-health-check:broken
export LAB_IMAGE_FIXED=atlas-health-check:fixed
```

## Investigate the failure

Build and start the supplied application. Port publishing is bound to loopback, so it is not exposed on the host's network interfaces.

```sh
docker build -t "$LAB_IMAGE_BROKEN" .
docker run -d --name "$LAB_CONTAINER" \
  --publish 127.0.0.1:18080:8080 "$LAB_IMAGE_BROKEN"
```

First check whether the application responds:

```sh
curl --include http://127.0.0.1:18080/health
```

Then inspect the container health state and the recent health-check results:

```sh
docker inspect --format '{{.State.Status}} / {{.State.Health.Status}}' "$LAB_CONTAINER"
docker inspect --format '{{range .State.Health.Log}}{{.ExitCode}} {{.Output}}{{end}}' "$LAB_CONTAINER"
docker logs --timestamps "$LAB_CONTAINER"
```

The health status may be `starting` immediately after launch. Allow a few seconds for the configured checks to run, then repeat the inspect commands. Record what the app returned, what the health check requested, and how those observations relate. Avoid editing the image until you can explain the discrepancy.

## Remediate and verify

Make the smallest change to `Dockerfile` that aligns the health check with the endpoint actually served by the application. Keep the health check inside the image, preserve the non-root user, and do not add tools or privileges the check does not need.

Stop and remove only the container created above, then rebuild and run the corrected image:

```sh
docker rm -f "$LAB_CONTAINER"
docker build -t "$LAB_IMAGE_FIXED" .
docker run -d --name "$LAB_CONTAINER" \
  --publish 127.0.0.1:18080:8080 "$LAB_IMAGE_FIXED"
```

After the check has run, verify both the runtime health status and the application response:

```sh
docker inspect --format '{{.State.Status}} / {{.State.Health.Status}}' "$LAB_CONTAINER"
curl --include http://127.0.0.1:18080/health
```

The process should remain running, Docker should report `healthy`, and the application should return HTTP `200`. Explain why an unhealthy Docker health status does not itself restart the container.

## Acceptance criteria

- The learner can build the supplied image and identify which files are in its build context.
- The learner captures evidence of the initial health-check failure before changing the Dockerfile.
- The learner explains the difference between the app's response and the container health status.
- The learner corrects the check without changing the application's health endpoint or running as root.
- The rebuilt container reaches `healthy`, returns HTTP `200`, and is then removed.
- The learner records the root cause, evidence, remediation and verification result.

## Troubleshooting

- **The Docker CLI cannot connect to the daemon:** start or select your local Docker Engine and confirm your account has permission to use it. This lab does not need privileged containers.
- **The image pull fails:** check network and registry access, then retry the build. The base image is hosted on Docker Hub.
- **The host port is in use:** choose a different host port, keep the container port `8080`, and use the new port for both `--publish` and `curl`.
- **The app is unreachable:** check `docker ps`, `docker logs`, and the published port. The server must listen on `0.0.0.0` inside the container.
- **Health stays `starting`:** wait a few seconds and inspect `.State.Health.Log` again. A health check only runs while the container process is running.

## Clean up

Remove the lab container and the two images created by this exercise. The script checks the lab label before deleting anything, and stops if a matching name belongs to another image or container:

```sh
./cleanup.sh
```

If a tag was not built, remove only the tag that exists. Verify that the lab container is gone and no longer running:

```sh
./verify-cleanup.sh
```

The first build downloads `node:22-alpine`, which may remain in the local cache. Remove that base image only if no other local image depends on it and you no longer need it.

## Solution walkthrough

<details>
<summary>Open after collecting your evidence</summary>

The app serves `GET /health`, while the Dockerfile's health command requests `/ready`. The app therefore responds with `404` to the health check but `200` to the direct `/health` request. The process is running, yet Docker reports it as unhealthy because the check tests the wrong route. Changing `/ready` to `/health`, rebuilding and starting a new container makes the health command test the endpoint the app actually serves.

</details>
