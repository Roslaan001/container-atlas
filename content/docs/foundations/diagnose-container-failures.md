---
title: Diagnose common container failures from evidence
description: A first-pass guide to crashes, memory kills, architecture mismatches, and graceful shutdown across local containers and managed orchestrators.
sidebar:
  order: 8
  label: Diagnose container failures
atlas:
  type: lesson
  status: draft
  last_reviewed: 2026-12-02
  level: intermediate
  environment: conceptual
  services: [Local, ECS, EKS]
  competencies:
    - foundations.diagnose.oom
    - foundations.diagnose.exec-format
    - foundations.shutdown.graceful
    - eks.diagnose.oomkilled
    - eks.diagnose.crashloop
    - eks.deploy.graceful-termination
  references:
    - title: Docker container exit status
      url: https://docs.docker.com/engine/containers/run/
    - title: Kubernetes Pod lifecycle
      url: https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/
    - title: Kubernetes debugging Pods
      url: https://kubernetes.io/docs/tasks/debug/debug-application/debug-pods/
    - title: Amazon ECS stopped task errors
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/stopped-task-errors.html
    - title: Amazon EKS workload best practices
      url: https://docs.aws.amazon.com/eks/latest/best-practices/scale-workloads.html
---

When a container stops, the status is a clue, not a diagnosis. Start with what the platform recorded, then compare it with the process exit, recent logs, resource events, and the image's target architecture. This sequence avoids changing memory limits or restarting workloads before you know what failed.

This is a conceptual first-pass guide; its overview is not a claim that every command or failure was reproduced on every platform. The incident pages linked below identify where their evidence was reproduced. For live AWS troubleshooting, use the matching [ECS playbook](/ecs/troubleshooting/) or [EKS workload guide](/eks/workloads/) and check its tested versions and limitations.

## Start with the layer that failed

Container failures usually show up at one of four layers:

1. **The process never started.** Look for image resolution, registry access, executable permissions, and CPU architecture errors.
2. **The process started and exited.** Check the exit code and the logs from that specific attempt.
3. **The runtime stopped the process.** Check for memory pressure, health check failures, eviction, or a requested termination.
4. **The platform keeps replacing it.** Check the controller's events and restart history; repeated replacement can hide the first failure.

Use the earliest failing layer as your starting point. A later symptom such as `CrashLoopBackOff` describes a retry pattern; it does not identify the original cause.

## Separate an application exit from a runtime kill

An exit code alone is incomplete evidence. In particular, code `137` means the process received `SIGKILL`; it does not prove that the out-of-memory killer sent it. A timeout, forced stop, or operator action can also end with that signal.

For a suspected memory kill, line up the process exit with the platform's evidence:

| Runtime | Check first | What it helps establish |
|---|---|---|
| Local container | Inspect the container state and host/runtime events | Whether the runtime reports an OOM kill and what limit applied |
| Kubernetes / EKS | Pod `lastState`, `reason`, events, and container or node metrics | Whether Kubernetes recorded `OOMKilled`, and whether the limit or node was under pressure |
| ECS | Stopped reason, container reason and exit code, plus task memory settings and logs | Whether the task stopped for an application exit, a memory limit, or another launch/runtime failure |

If the runtime does not report an OOM event, keep other causes open. Compare the configured limit with observed usage and the application's own logs before raising a limit. A higher limit can mask a leak or move pressure to the host.

## Read restart states as history

`CrashLoopBackOff` means Kubernetes is delaying another restart after repeated failures. Inspect the *previous* container attempt, not only the current Pod summary:

```sh
kubectl describe pod POD
kubectl logs POD --previous
```

Use the last termination reason and exit code to decide whether the process crashed, was killed, or completed normally. Then inspect configuration, mounted files, probes, and resource limits that could explain that exact attempt. A process that exits successfully may still be wrong for a Deployment if it is expected to keep serving traffic.

## Check architecture before changing the workload

An `exec format error` often means the image contains an executable built for a different CPU architecture than the node. Compare the image manifest platforms with the target runtime (`amd64`/`x86_64` or `arm64`/`aarch64`). For a mixed-architecture Kubernetes cluster, also check which node the Pod selected and whether the image index includes that platform.

Build or publish the needed platform variant, or constrain placement when the workload truly requires a particular architecture. Do not infer architecture from the image tag; inspect its manifest.

## Treat termination as a normal path

Schedulers send `SIGTERM` when replacing, scaling in, or draining workloads. The process should stop accepting new work, finish or safely abandon in-flight work, flush required state, and exit before the grace period ends. If it ignores the signal or its wrapper fails to forward it, the runtime may later send `SIGKILL`.

Test the whole path: the application handler, PID 1 or entrypoint behavior, load balancer deregistration, and the platform's termination grace period. A graceful-shutdown practice is available for a local container, and the EKS Auto Mode lab demonstrates how termination settings affect requests during rollout.

## A compact investigation order

1. Record the workload identifier, timestamp, node or task, image digest, and the exact attempt that failed.
2. Read platform events and termination reason before restarting or editing the workload.
3. Retrieve logs for the failed attempt and compare their timestamps with the event timeline.
4. Check image architecture, command/entrypoint, probes, and resource limits against the target runtime.
5. Change one cause at a time, then verify the new attempt reaches the expected state and stays healthy.

## AWS evidence drill

Work through the [two-container exit-code-137 incident](/incidents/exit-code-137/) and the [EKS architecture-mismatch incident](/incidents/exec-format-error/) before opening their hints. For each workload, write down:

1. The stage that failed: image start, application process, runtime termination, or platform replacement.
2. The single strongest piece of evidence and what it proves.
3. The next AWS or Kubernetes check you would run before changing the workload.
4. One targeted fix and the signal you would use to verify it.

Your answer is complete when it distinguishes the two code-137 causes using AWS task or Pod evidence, and connects the Fargate startup failure to the image and task architectures. Calling a failure from its status alone does not pass the check.

<details>
<summary>Check the answer after you investigate</summary>

The memory failure is confirmed by the platform's OOM evidence and the workload's memory usage against its configured limit. The separate shutdown failure follows an explicit stop: ECS waited for its configured stop timeout, and the process was then killed. For the architecture incident, the ECS task's `exec format error` means the executable in the pulled image did not match the task's CPU architecture. The first targeted checks are the task's `stoppedReason` and container details, then the image manifest and ECS `runtimePlatform`.

</details>

For service-specific evidence, continue with the [ECS troubleshooting playbook](/ecs/troubleshooting/), [EKS workload guide](/eks/workloads/), or the [incident library](/incidents/).
