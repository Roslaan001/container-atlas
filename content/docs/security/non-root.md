---
title: Run containers as a non-root user
description: Most base images run as root. What changes when an ECS task runs as a non-root user, and with a read-only root filesystem, measured on Fargate.
sidebar:
  order: 2
  label: Non-root containers
atlas:
  type: lesson
  services: [Fargate]
  status: aws-verified
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-20
  level: intermediate
  environment: aws
  aws_region: eu-west-2
  tested_with:
    - Amazon ECS on AWS Fargate, 0.25 vCPU / 512 MiB tasks, python:3.13-alpine
    - AWS CLI 2.41.2
  competencies:
    - security.runtime.non-root
  references:
    - title: Amazon ECS task definition parameters (user, readonlyRootFilesystem)
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task_definition_parameters.html
    - title: Dockerfile reference, USER
      url: https://docs.docker.com/reference/dockerfile/#user
  known_limitations:
    - Measured twice on Fargate in eu-west-2, on 2026-11-20 and 2026-11-21, with the same results (evidence/ecs-secrets-nonroot in the repository).
    - How OpenShift enforces non-root users (Security Context Constraints) gets its own page, tested on a ROSA cluster.
  practice_rubric:
    mode: practical
    objective: Verify the effective container user, filesystem write boundaries, and non-privileged listening port from runtime evidence.
    task: |
      In an AWS sandbox, run the repository's ECS secrets and non-root reproduction exercise from evidence/ecs-secrets-nonroot/reproduce-ecs.sh. Compare the root, non-root, and non-root/read-only-root-filesystem cases. Record effective UID/GID, write results for the relevant paths, and bind results for ports 80 and 8080. Explain which writable paths the real application requires and how it would receive them safely.
    acceptance_criteria:
      - Show a non-zero runtime UID and identify the image or task-definition setting that selected it.
      - Demonstrate that writes to the read-only root filesystem fail and that any required writable directory is explicitly mounted.
      - Show why port 80 fails for the non-root process and how a high container port is exposed through the service.
      - Explain the difference between image ownership, runtime user, and filesystem mount permissions.
      - Remove all exercise resources and submit no secrets or unredacted account identifiers.
    evidence: command-output
    evaluation: self-assessed
---

Unless an image says otherwise, its process runs as **root** inside the container. Containers isolate processes, but root inside a container still has more power than it needs: it can change any file in the image, bind privileged ports and, if something else goes wrong, has more to work with. AWS's advice is short: "As a security best practice, always use a non-root user" ([task definition parameters](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task_definition_parameters.html)).

## What we measured

The same small program ran in three Fargate tasks with the public `python:3.13-alpine` image. It printed its user, tried to write three files and tried to bind two ports.

| | Default (the image's user) | `user: "1000:1000"` | `user: "1000:1000"` and `readonlyRootFilesystem: true` |
|---|---|---|---|
| User | `uid=0 gid=0` (root) | `uid=1000 gid=1000` | `uid=1000 gid=1000` |
| Write `/tmp/probe` | ok | ok | `Read-only file system` |
| Write `/probe` | ok | `Permission denied` | `Read-only file system` |
| Write `/root/probe` | ok | `Permission denied` | `Read-only file system` |
| Bind port 80 | ok | `Permission denied` | `Permission denied` |
| Bind port 8080 | ok | ok | ok |

Two practical consequences:

- **A non-root process can't listen on port 80.** Listen on a high port such as 8080 and let the load balancer or target group map to it. The labs on this site do exactly that.
- **A read-only root filesystem blocks `/tmp` too.** If the application needs scratch space, give it a volume for that path rather than turning the setting off.

## Two ways to set the user

**In the image**, so it's non-root everywhere it runs:

```dockerfile
FROM public.ecr.aws/docker/library/python:3.13-alpine
WORKDIR /app
COPY app.py .
USER 1000
CMD ["python", "app.py"]
```

**In the task definition**, which overrides the image for that task:

```json
{ "name": "app", "user": "1000:1000", "readonlyRootFilesystem": true }
```

Set it in the image when you build it, and in the task definition when you run an image you don't control. If a file the application needs is owned by root, fix the ownership in the Dockerfile (`COPY --chown=1000:1000 …`) instead of going back to root.

## Checklist

- Images end with a `USER` that isn't root.
- The application listens on a port above 1023.
- Turn on `readonlyRootFilesystem`, and mount a volume for anything that must be writable.
- On EC2 tasks with `host` network mode, the documentation says never to run as UID 0.
