---
title: "Capstone: build and operate a local container"
description: Turn a small HTTP service into a traceable, non-root container, diagnose a health-check failure, and hand it over with evidence and verified cleanup.
sidebar:
  order: 21
atlas:
  type: practice
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: beginner
  environment: local
  competencies:
    - docker.architecture.cli
    - docker.build.images
    - docker.run.diagnose
    - docker.security.optimize
    - foundations.health.checks
  references:
    - title: Dockerfile reference
      url: https://docs.docker.com/reference/dockerfile/
    - title: Docker HEALTHCHECK reference
      url: https://docs.docker.com/reference/dockerfile/#healthcheck
    - title: Docker container run reference
      url: https://docs.docker.com/reference/cli/docker/container/run/
    - title: Finch building images
      url: https://runfinch.com/docs/getting-started/building-images/
    - title: Finch running containers
      url: https://runfinch.com/docs/getting-started/running-containers/
  known_limitations:
    - This capstone is a local project brief and self-review rubric, not an automated practical assessment or a verified competency result.
    - Docker and Finch runtimes vary by version, host operating system and CPU architecture; record the runtime and versions you used.
    - The project does not exercise ECS, EKS, a load balancer, or AWS identity and networking behavior.
    - This capstone brief was reviewed against the linked lab and runtime documentation on 2026-12-26 without a recorded end-to-end execution.
---

## Scenario

A team has a small HTTP service that must be packaged for local development and handed to another engineer. The service starts, but the first image has an incorrect container health check. Build the image, investigate the failure from runtime evidence, correct it, and leave behind an operational handoff that someone else can reproduce.

Use the sample app from the [local container health-check lab](/docker/local-container-health-lab/) as your starting point. Complete the lab first, then extend or adapt the same project for this capstone. The project uses only Docker or Finch on your machine. It creates no AWS resources and has **US$0 cloud cost**; local CPU, memory, disk and the base-image download still apply.

## Constraints

- Keep the application and all test traffic local. Publish the service on loopback, not every host interface.
- Run as a non-root user. Do not add `--privileged`, host networking, host PID mode, the container-engine socket, or sensitive host mounts.
- Do not put credentials or private data in the image, build context, logs, screenshots, or evidence record.
- Do not use AWS credentials or create cloud resources for this project.
- Keep one project directory and use distinct names for its image tags and container. Check for name and port conflicts before starting it.
- Support either Docker or Finch. Record the CLI, version, host OS and CPU architecture in the handoff.

## Project work

### 1. Define the workload

Write a short README that identifies the service's port, health endpoint, startup command, expected response, runtime CLI and intended audience. State what the health check proves and what it does not prove. This sample has no persistent data or external dependency; do not add infrastructure that the service does not need.

### 2. Build a traceable image

Create or adapt a Dockerfile and a `.dockerignore`. Use a specific base-image tag, copy only required application files, and run the process as a non-root user. Build separate `broken` and `fixed` tags so the failure and recovery can be compared. Record the image tag and image ID or digest for the fixed build, plus any platform assumption.

### 3. Diagnose and repair the failure

Configure the broken tag to check a path the app does not serve. Run it with loopback-only port publication. Before editing the Dockerfile, collect:

- the container process and health states;
- the application response from its documented health endpoint;
- the health-check command output, including the failing response;
- the application logs and the runtime and image versions.

Explain how the service can return a successful response while the container is unhealthy. Change only the health-check configuration, build the fixed tag, and verify that the process remains running, the health state becomes `healthy`, and the endpoint returns HTTP `200`. Explain why a Docker or Finch unhealthy state alone does not restart the container.

Use `docker inspect` for Docker or `finch inspect --type container` for Finch to inspect health state. Finch health checks require Finch 1.14 or newer. If your Finch build does not expose health status, record that as a runtime limitation and do not claim that verification passed.

### 4. Review security and operations

Inspect the fixed image and running container. Confirm the configured user is non-root, the exposed port and published host address match the README, and no secrets or unnecessary files entered the image. Capture the relevant logs and health state. Note any differences between Docker and Finch output instead of assuming their runtimes behave identically.

### 5. Clean up and hand off

Remove the project container and both project image tags using the runtime you selected. The health-check lab's cleanup scripts (`labs/docker-health-check/cleanup.sh` and `verify-cleanup.sh`) support both Docker and Finch and refuse to remove resources without `LABEL org.container-atlas.lab="docker-health-check"`; if you use distinct resource names, keep that label and export `LAB_CONTAINER`, `LAB_IMAGE_BROKEN`, and `LAB_IMAGE_FIXED` when running them. Run its verification script, then include the result in your README. Leave the downloaded base image in the local cache unless you have checked that no other image depends on it.

## Deliverables

Provide a small repository or directory containing:

1. Application source, Dockerfile and `.dockerignore`.
2. README with the workload contract, build and run commands, selected runtime, versions and platform.
3. A short incident note with initial evidence, root cause, one corrective change and post-fix verification.
4. Image identity and security review, including the non-root check and any known limits.
5. Cleanup and cleanup-verification output.

Redact usernames, private paths, account information and other host details before sharing screenshots or command output. Do not submit credentials or upload evidence to Container Atlas; store it locally or in a repository you control.

## Acceptance criteria

- Another engineer can build and run the service from the documented project directory.
- The broken version stays running but is shown unhealthy, and the diagnosis is supported by both application and health-check evidence.
- The fixed image runs as non-root, has the intended health check, and returns HTTP `200` while the runtime reports `healthy`.
- The project identifies its image and runtime versions and separates observed results from assumptions.
- The application is bound to loopback for local access, uses no cloud services or credentials, and leaves no project container or image tags after verified cleanup.
- The handoff names one operational limitation and one useful next check before using this pattern in an orchestrated environment.

## Self-review rubric

| Area | Review question | Weight |
|---|---|---:|
| Build and traceability | Are build context, base tag, image identity and platform recorded clearly? | 20 |
| Security | Is the process non-root, the published port loopback-only, and the image free of secrets and unnecessary files? | 20 |
| Investigation | Does the incident note distinguish process state, application response and container health using captured evidence? | 25 |
| Remediation and verification | Is the change limited to the cause, and is recovery checked from the runtime and app? | 20 |
| Reproducibility and cleanup | Can another engineer repeat the task and verify the named local resources were removed? | 15 |

Use this rubric for self-review or a peer discussion. A score is not an independently verified result, a professional certification, or an automatic change to a competency state. To claim independent demonstration, retain your project and explain the evidence without following the page step by step.
