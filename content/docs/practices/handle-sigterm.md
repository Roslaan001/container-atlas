---
title: Handle SIGTERM in every container
description: Every container should exit cleanly and quickly on SIGTERM. Without this, deployments and scale-in drop requests and wait out their full stop timeout.
atlas:
  type: practice
  status: locally-tested
  last_reviewed: 2026-11-19
  level: intermediate
  environment: local
  tested_with:
    - Podman 6.1.3 (rootless, cgroup v2)
    - python:3.13-alpine image
    - Amazon ECS on AWS Fargate, platform version 1.4.0 (eu-west-2)
  aws_region: eu-west-2
  competencies:
    - foundations.shutdown.graceful
    - ecs.deploy.graceful-shutdown
    - eks.deploy.graceful-termination
  references:
    - title: Amazon ECS task definition parameters (stopTimeout)
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task_definition_parameters.html
    - title: Kubernetes, Pod lifecycle (termination of pods)
      url: https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/
    - title: signal(7), Linux manual page
      url: https://man7.org/linux/man-pages/man7/signal.7.html
  known_limitations:
    - Reproduced locally with Podman and on ECS Fargate (eu-west-2, 2026-11-19). The EKS behaviour is taken from Kubernetes documentation and has not been reproduced on EKS yet.
---

## The practice

Every containerized process should exit cleanly, and well within the platform's stop timeout, when it receives `SIGTERM`.

## Why

ECS, EKS, Docker and Podman all stop containers the same way: send `SIGTERM`, wait, then send `SIGKILL`. If your process ignores `SIGTERM`:

- every deployment and every scale-in event waits out the **full** timeout,
- in-flight requests are cut off by the final `SIGKILL`,
- the container exits with **137**, which is easily mistaken for an out-of-memory kill.

The most common cause is surprising: **an application running as PID 1 ignores `SIGTERM` unless it installs a handler**, even when the same program exits normally on your laptop.

## Evidence

Reproduced in the [Exit code 137 incident](/incidents/exit-code-137/):

- **Locally,** with a 10-second timeout, an unmodified Python process took 10.3 s to stop and exited with 137. With a `SIGTERM` handler, it stopped in 0.36 s with exit code 0.
- **On ECS Fargate,** with `stopTimeout: 10`, the unhandled version took 21.4 s from `stoppingAt` to `executionStoppedAt` and exited with 137. The handled version took 12.4 s and exited with 0. `initProcessEnabled: true` took 12.6 s and exited with 143.

## How to check

```console
$ time docker stop -t 10 <container>      # should return well under 10 s
$ docker inspect <container> --format '{{.State.ExitCode}}'
```

Exit code 0 or 143 means the process honoured `SIGTERM`. Exit code 137 after a stop, together with a stop time close to the timeout, means it did not.

## How to apply

1. Install a `SIGTERM` handler that stops accepting new work, finishes in-flight work and exits.
2. Use the exec form for `CMD` and `ENTRYPOINT` (`["python", "app.py"]`), so that your process, not a shell, receives the signal.
3. As a safety net, run an init process (`--init` locally, or a small init such as tini in the image).

## Service specifics

| | Stop sequence | Setting |
|---|---|---|
| **Amazon ECS** | `SIGTERM`, wait, `SIGKILL` | `stopTimeout` in the container definition. On Fargate it defaults to 30 seconds, with a maximum of 120 seconds. `linuxParameters.initProcessEnabled: true` runs an init process as PID 1 (verified on Fargate). |
| **Amazon EKS** | `preStop` hook (if any), `SIGTERM`, wait, `SIGKILL` | `terminationGracePeriodSeconds` on the pod (30 seconds by default). |

## Trade-offs

A longer timeout gives slow requests time to finish, but it also slows down every deployment and every scale-in. Fix the shutdown path before you raise the timeout.
