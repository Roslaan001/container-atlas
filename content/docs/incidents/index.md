---
title: Incident Library
description: Realistic failures, built from evidence we reproduced. Each incident gives you the evidence first and the answer last.
sidebar:
  order: 0
  label: All incidents
atlas:
  type: meta
  status: draft
  last_reviewed: 2026-11-20
---

Each incident is an investigation, not a quiz. You get the briefing and the evidence (logs, events, API output) as it was captured when we reproduced the failure. Form a hypothesis, then open the hints one at a time. Every page says where its evidence came from.

| Incident | You'll see | Services | Level |
|---|---|---|---|
| [Two containers, one exit code: 137](/incidents/exit-code-137/) | Exit code 137, `OOMKilled`, slow shutdowns | Local, ECS, EKS | Intermediate |
| [Works on my laptop: exec format error](/incidents/exec-format-error/) | `exec format error`, `Runtime.InvalidEntrypoint`, `CannotPullContainerError` | ECS, Lambda, EKS | Intermediate |
| [Migration day: three services won't start](/incidents/image-pull-failures/) | `CannotPullContainerError`, `ResourceInitializationError`, `ImagePullBackOff` | ECS, EKS | Beginner |
| [It keeps restarting: three containers that exit immediately](/incidents/container-exits-immediately/) | `CrashLoopBackOff`, circuit breaker "tasks failed to start" | ECS, EKS | Beginner |
| [Release day: the services that never become stable](/incidents/service-never-stable/) | `Target.ResponseCodeMismatch`, `Target.Timeout`, failed container health checks | ECS | Intermediate |
| [The overnight queue that never moved](/incidents/batch-stuck-runnable/) | Batch jobs stuck in `RUNNABLE`, a time-limit action that never fires | Batch | Intermediate |

## Find an incident by symptom

| If you're seeing… | Start with |
|---|---|
| A container exits with **137** | [Two containers, one exit code: 137](/incidents/exit-code-137/) |
| **exec format error**, or Lambda's **`Runtime.InvalidEntrypoint`** | [Works on my laptop](/incidents/exec-format-error/) |
| **`CannotPullContainerError`**, **`ResourceInitializationError`** or **`ImagePullBackOff`** | [Migration day](/incidents/image-pull-failures/) |
| **`CrashLoopBackOff`**, or an ECS service that keeps replacing tasks | [It keeps restarting](/incidents/container-exits-immediately/) |
| An ECS service that **never reaches a steady state** behind a load balancer | [Release day](/incidents/service-never-stable/) |
| AWS Batch jobs that stay **`RUNNABLE`** and never start | [The overnight queue that never moved](/incidents/batch-stuck-runnable/) |
