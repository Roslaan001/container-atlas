---
title: Diagnose common container failures from evidence
description: A first-pass guide to crashes, memory kills, architecture mismatches, and graceful shutdown across local containers and managed orchestrators.
sidebar:
  order: 8
  label: Diagnose container failures
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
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
    - title: Bash Reference Manual, exit status
      url: https://www.gnu.org/software/bash/manual/html_node/Exit-Status.html
    - title: execve(2), Linux manual page
      url: https://man7.org/linux/man-pages/man2/execve.2.html
    - title: Docker multi-platform builds
      url: https://docs.docker.com/build/building/multi-platform/
    - title: Kubernetes Pod lifecycle
      url: https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/
    - title: kubectl logs command reference
      url: https://kubernetes.io/docs/reference/kubectl/generated/kubectl_logs/
    - title: Kubernetes resource management
      url: https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/
    - title: Amazon ECS stopped task errors
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/stopped-task-errors.html
    - title: Amazon ECS StopTask API
      url: https://docs.aws.amazon.com/AmazonECS/latest/APIReference/API_StopTask.html
    - title: Amazon ECS RuntimePlatform API
      url: https://docs.aws.amazon.com/AmazonECS/latest/APIReference/API_RuntimePlatform.html
  known_limitations:
    - This lesson presents a conceptual investigation. The linked incidents document their own reproduction environments and evidence.
---

You should know how to identify a container image and read basic container or Pod status. Use this guide to identify the failed attempt, distinguish a memory kill from other exits, and check for an architecture mismatch or a shutdown timeout. The incident exercises provide evidence to work through without deploying a workload.

## Start with the layer that failed

Container failures usually show up at one of four layers:

1. **The process never started.** Look for image resolution, registry access, executable permissions, and CPU architecture errors.
2. **The process started and exited.** Check the exit code and the logs from that specific attempt.
3. **The runtime stopped the process.** Check for memory pressure, health check failures, eviction, or a requested termination.
4. **The platform keeps replacing it.** Check the controller's events and the history of earlier instances before their logs disappear.

Use the earliest failing layer as your starting point. If Kubernetes shows `CrashLoopBackOff`, use the last terminated container attempt to investigate the cause.

## Separate an application exit from a runtime kill

Under the common `128 + signal number` convention, exit status `137` is consistent with `SIGKILL` (signal 9). A program can also choose to exit with status `137`. Use runtime evidence to distinguish a memory kill, a stop timeout, another forced kill, or an application exit.

For a suspected memory kill, line up the process exit with the platform's evidence:

| Runtime | Check first | What it helps establish |
|---|---|---|
| Local container | Inspect the container state and host/runtime events | Whether the runtime reports an OOM kill and what limit applied |
| Kubernetes / EKS | The container's terminated state (current or previous), Pod events, and container or node metrics | Whether Kubernetes recorded `OOMKilled` for that attempt, and whether usage approached the container limit or the node was under pressure |
| ECS | Task `stopCode` and `stoppedReason`, plus container `reason` and `exitCode`, memory settings and logs | Whether the evidence points to an application exit, a memory kill, or another launch or runtime failure |

If the runtime does not report an OOM event, keep other causes open. Compare the configured limit with observed usage and the application's own logs before raising a limit. A higher limit can mask a leak or move pressure to the host.

## Read restart states as history

`CrashLoopBackOff` means Kubernetes is delaying the next restart after repeated container exits. Replace the placeholders with the affected namespace, Pod and container, then inspect the Pod events and the previous instance's logs.

```sh
kubectl describe pod POD -n NAMESPACE
kubectl logs POD -n NAMESPACE -c CONTAINER --previous
```

The previous logs are available only if an earlier instance of that container in the same Pod produced logs the kubelet still retains. Use the termination reason, exit code and events to guide checks of configuration, mounts, probes and resource limits. Startup and liveness probe failures can trigger restarts. A readiness probe failure affects traffic routing. A successful exit can also cause repeated restarts if the Pod uses `restartPolicy: Always`, as Deployments do.

## Check architecture before changing the workload

An `exec format error` can mean the entrypoint is built for a different CPU architecture, has an unrecognised executable format, or is a script without a valid shebang. Compare the pulled image's platform with the target (`amd64`/`x86_64` or `arm64`/`aarch64`). If those match, inspect the entrypoint and any binaries copied into the image. On a mixed-architecture Kubernetes cluster, check the architecture of the node that received the Pod and the platform variants in the image index.

If the architectures differ, publish the required variant or constrain placement when the workload requires a specific architecture. Use the registry manifest or image index for the exact image reference you deployed, since tags can move.

## Treat termination as a normal path

During a graceful stop, the runtime typically sends `SIGTERM` to the main process in a Linux container. Check the configured stop signal and grace period because they can vary by image and platform. The application should stop accepting new work, finish or safely abandon in-flight work, flush required state and exit before the deadline. If the entrypoint fails to forward the signal or the application misses the deadline, the runtime can end the remaining work with `SIGKILL`.

When testing shutdown, include the application handler, PID 1 or entrypoint behavior, load balancer deregistration, and the platform's termination grace period. Use the [local SIGTERM practice](/practices/handle-sigterm/) to observe how an entrypoint and application handler affect shutdown.

## A compact investigation order

1. Record the workload identifier, timestamp, node or task, image digest, and the exact attempt that failed.
2. Read platform events and termination reason before restarting or editing the workload.
3. Retrieve logs for the failed attempt and compare their timestamps with the event timeline.
4. Check image architecture, command/entrypoint, probes, and resource limits against the target runtime.
5. Change one cause at a time, then verify the new attempt reaches the expected state and stays healthy.

## AWS evidence drill

Work through the [two-container exit-code-137 incident](/incidents/exit-code-137/) and the [architecture-mismatch incident](/incidents/exec-format-error/) before opening their hints. For each workload, write down:

1. The stage that failed: image start, application process, runtime termination, or platform replacement.
2. The single strongest piece of evidence and what it proves.
3. The next AWS or Kubernetes check you would run before changing the workload.
4. One targeted fix and the signal you would use to verify it.

Use AWS task or Pod evidence to distinguish the two code-137 causes. Then connect the Fargate startup failure to both the image architecture and the task architecture.

<details>
<summary>Check the answer after you investigate</summary>

The memory case had a container-level reason of `OutOfMemoryError` on ECS and `OOMKilled` on EKS. The other container reached exit status 137 after a user-initiated ECS stop, and the elapsed time and signal-handling comparison support a stop timeout. For the architecture case, the `exec format error` came from a `linux/arm64` executable in an `X86_64` Fargate task. Confirm those values in the image metadata and ECS task definition's `runtimePlatform` (which defaults to `X86_64` when omitted) after inspecting the task's `stoppedReason`, container details and logs.

</details>

For service-specific evidence, continue with the [ECS troubleshooting playbook](/ecs/troubleshooting/), [EKS workload guide](/eks/workloads/), or the [incident library](/incidents/).
