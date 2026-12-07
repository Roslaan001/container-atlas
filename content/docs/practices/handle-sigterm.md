---
title: Handle SIGTERM in every container
description: Every container should exit cleanly and quickly on SIGTERM. Without this, deployments and scale-in drop requests and wait out their full stop timeout.
atlas:
  type: practice
  services: [ECS, EKS, Fargate]
  status: locally-tested
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-19
  level: intermediate
  environment: local
  tested_with:
    - Podman 6.1.3 (rootless, cgroup v2)
    - python:3.13-alpine image
    - Amazon ECS on AWS Fargate, platform version 1.4.0 (eu-west-2)
    - Amazon EKS 1.37 with EKS Auto Mode and an Application Load Balancer Ingress (eu-west-2)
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
    - title: Optimize load balancer connection draining parameters for Amazon ECS (AWS best practice)
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/load-balancer-connection-draining.html
    - title: Elastic Load Balancing, target group deregistration delay
      url: https://docs.aws.amazon.com/elasticloadbalancing/latest/application/edit-target-group-attributes.html#deregistration-delay
    - title: Kubernetes, container lifecycle hooks
      url: https://kubernetes.io/docs/concepts/containers/container-lifecycle-hooks/
    - title: signal(7), Linux manual page
      url: https://man7.org/linux/man-pages/man7/signal.7.html
  known_limitations:
    - 'Reproduced locally with Podman, on ECS Fargate and on EKS Auto Mode. An in-VPC Fargate probe run in eu-west-2 on 2026-12-05 recorded 5 failures in 140 requests across three rollouts without a preStop hook (one ALB 502 and four probe timeouts), and 0 in 156 requests across three rollouts with a 15-second preStop sleep. During three 10-minute consolidation windows it recorded 0 failures in 1,807 requests, but Auto Mode did not consolidate either c6a.large node; events said it could not replace them with a cheaper node. See evidence/eks-consolidation/captures-2026-12-05/.'
---

## AWS guidance

The ECS best practices page [Optimize load balancer connection draining parameters](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/load-balancer-connection-draining.html#sigterm-responsiveness) describes this directly. ECS first sends the stop signal (`SIGTERM` unless the image sets a different `STOPSIGNAL`), then `SIGKILL`. When an application ignores `SIGTERM`, ECS has to wait out the stop timeout before killing it. AWS recommends trapping `SIGTERM` so the application stops accepting new requests, finishes in-flight ones and exits on its own.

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
- **On EKS,** with `terminationGracePeriodSeconds: 10`, `kubectl delete pod` took 12.3 s for the unhandled version and 2.8 s for the handled one.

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
| **Amazon EKS** | `preStop` hook (if any), `SIGTERM`, wait, `SIGKILL` | `terminationGracePeriodSeconds` on the pod (30 seconds by default). A `preStop` sleep keeps the pod serving while load balancers deregister it. |

## Exiting fast is not enough behind a load balancer

Handling `SIGTERM` makes a container stop quickly. Behind a load balancer, stopping quickly can **cause** errors: the load balancer may keep sending requests to a pod or task for a few seconds after it has been told to stop.

We measured this on EKS Auto Mode with nginx behind an Application Load Balancer, using a rolling update of a two-replica Deployment while sending a request about every half second from an external client over the internet:

| Rollout | Requests | Failed | Failure details |
|---|---|---|---|
| No `preStop` hook, first run | 23 | 7 | 7 `502 Bad Gateway` from the load balancer (`Server: awselb/2.0`) |
| No `preStop` hook, second run | 97 | 2 | 1 `502 Bad Gateway` from the load balancer, 1 client connection timeout |
| No `preStop` hook, third run (fresh cluster) | 101 | 2 | 2 `502 Bad Gateway` from the load balancer |
| `preStop` sleep of 15 seconds, three runs | 299 | 0 | 0 errors |

The `502` responses came directly from the load balancer (`Server: awselb/2.0`), confirming that the ALB forwarded requests to target IP addresses where the pod had already stopped listening. The connection timeout represents an external client-to-ALB drop. With the 15-second `preStop` sleep, the load balancer had time to deregister old targets before the process exited, eliminating failures across all three rollouts.

An in-VPC follow-up used a Python HTTP server behind an internal ALB and a Fargate probe at one request per second. Across three rollouts without a `preStop` hook, 5 of 140 requests failed: one ALB 502 and four probe timeouts. With a 15-second `preStop` sleep, none of 156 requests failed. In three 10-minute consolidation windows, none of 1,807 requests failed, but Auto Mode did not consolidate the two `c6a.large` nodes, so those windows do not measure the effect of an actual consolidation. The full run, including Kubernetes events and request logs, is in `evidence/eks-consolidation/captures-2026-12-05/` in the repository.

The fix is to keep serving for a short time after the stop begins, while the load balancer deregisters the target:

```yaml
lifecycle:
  preStop:
    sleep:
      seconds: 15
```

The `sleep` action is built into Kubernetes (EKS 1.37 accepted it), so the image doesn't need a `sleep` binary. On older clusters, use `exec: { command: ["sleep", "15"] }`. Keep `preStop` delay plus shutdown time below `terminationGracePeriodSeconds` (30 seconds by default), or the kubelet sends `SIGKILL` anyway.

On ECS, the service deregisters the task from the target group before it stops the container, and the target group's **deregistration delay** controls how long in-flight requests get. In our ECS Express Mode lab, a canary deployment completed with no failed requests.

## Trade-offs

A longer timeout gives slow requests time to finish, but it also slows down every deployment and every scale-in. Fix the shutdown path before you raise the timeout.
