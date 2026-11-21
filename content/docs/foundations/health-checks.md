---
title: Health checks that help instead of hurt
description: Container health checks, load balancer health checks and Kubernetes probes ask different questions. Get them wrong and they kill healthy applications or hide broken ones.
sidebar:
  order: 5
atlas:
  type: lesson
  status: aws-verified
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-20
  level: intermediate
  environment: aws
  aws_region: eu-west-2
  tested_with:
    - Amazon ECS on AWS Fargate, platform version 1.4.0, behind an Application Load Balancer
    - Amazon EKS 1.37 with EKS Auto Mode
    - python:3.13-alpine running a small HTTP service with /healthz
  competencies:
    - foundations.health.checks
  references:
    - title: Optimize load balancer health check parameters for Amazon ECS (AWS best practice)
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/load-balancer-healthcheck.html
    - title: Amazon ECS task definition parameters (healthCheck)
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task_definition_parameters.html
    - title: Health checks for Application Load Balancer target groups
      url: https://docs.aws.amazon.com/elasticloadbalancing/latest/application/target-group-health-checks.html
    - title: Kubernetes, configure liveness, readiness and startup probes
      url: https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/
  known_limitations:
    - Each failure mode was reproduced once on ECS and once on EKS on 2026-11-19; the EKS probe results were reproduced again on 2026-11-21 with the same outcome. Timings depend on the health check settings listed with each result.
---

A health check is a question someone keeps asking your container. Three different "someones" can ask, each with a different question and a different reaction to the answer:

| Who asks | Question | What happens on "no" |
|---|---|---|
| **The load balancer** (ALB target group) | "Should I send you traffic?" | Stops routing to the target. On ECS, the service then **replaces the task**. |
| **The container runtime** (ECS task definition `healthCheck`, Docker `HEALTHCHECK`) | "Is this container working?" | Marks it unhealthy. On ECS, an essential container that is unhealthy gets the **task replaced**. |
| **Kubernetes probes** | Readiness: "should I send you traffic?" Liveness: "should I restart you?" Startup: "have you finished starting?" | Readiness: removed from Service endpoints. Liveness: **container restarted**. Startup: liveness and readiness wait until it passes. |

Everything below was reproduced on ECS Fargate behind an ALB, and on EKS Auto Mode. The app answers `200` on `/healthz` and `404` on `/`.

## What AWS recommends for load balancer health checks

The [ECS best practices page on load balancer health checks](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/load-balancer-healthcheck.html) makes three points worth knowing by heart:

- By default an ALB checks every **30 seconds** and needs **5** consecutive successes to consider an unhealthy target healthy again. With those defaults, recovery takes **2 minutes 30 seconds**.
- **A newly registered target needs only one successful check** to become healthy, whatever the healthy threshold says. The threshold applies when a target recovers.
- If your service starts and stabilises in under 10 seconds, AWS suggests an interval of **5 seconds** and a healthy threshold of **2**.

Our test target groups used a 10-second interval with thresholds of 2.

## Failure 1: checking a path the app doesn't serve

The target group checked `/`, which returns 404.

```text title="aws elbv2 describe-target-health"
10.95.0.158  unhealthy  Target.ResponseCodeMismatch  Health checks failed with these codes: [404]
```

ECS replaced the task three times, then the deployment circuit breaker failed the deployment. Each stopped task said:

```text
stopCode: ServiceSchedulerInitiated
stoppedReason: Task failed ELB health checks in (target-group …)
container exitCode: 137
```

The exit code is 137 because the test app runs as PID 1 without a `SIGTERM` handler. The [exit 137 incident](/incidents/exit-code-137/) explains why.

## Failure 2: the load balancer can't reach the task

Same app, correct path, but the task's security group had no rule allowing the load balancer in:

```text
10.95.0.59  unhealthy  Target.Timeout  Request timed out
```

The reason code tells you which problem you have: **`Target.ResponseCodeMismatch`** means the app answered with the wrong code. **`Target.Timeout`** means nothing answered, which usually points at security groups, the wrong port, or an app that isn't listening.

:::caution[The load balancer still served the broken service]
**The load balancer still served the broken service.** While the `/` health check was failing, requests to the service through the ALB returned `200`. When every target in a target group is unhealthy, an Application Load Balancer **fails open** and routes to all of them anyway. So "the site works" doesn't prove the health checks pass, and "health checks fail" doesn't always mean users see errors. See [health checks for target groups](https://docs.aws.amazon.com/elasticloadbalancing/latest/application/target-group-health-checks.html).
:::

## Failure 3: a slow start with no grace period

The app needed 120 seconds before it listened. With no `healthCheckGracePeriodSeconds`, the first task failed its checks and was replaced:

```text title="Service events (abridged)"
23:31:56  has started 1 tasks: (task 0b01…)
23:32:37  has started 1 tasks: (task 5ae6…). Amazon ECS replaced 1 tasks due to an unhealthy status.
23:33:17  (task 0b01…) (port 8080) is unhealthy in (target-group …) due to (reason Health checks failed).
23:34:50  has started 1 tasks: (task a14a…). Amazon ECS replaced 1 tasks due to an unhealthy status.
23:35:41  (task a14a…) (port 8080) is unhealthy in (target-group …) due to (reason Health checks failed).
23:36:01  (deployment …) deployment completed.
```

It **succeeded, by luck**. ECS starts a replacement before it stops an unhealthy task, and while that was happening the second task finished its 120-second startup and passed its checks. The deployment completed with **2 failed tasks; the circuit breaker fails the deployment at 3**. A slightly slower start, or a busier host, and the same deployment fails.

The same app with `healthCheckGracePeriodSeconds: 180` started one task and completed with **no replacements**. The grace period tells the ECS service scheduler to ignore unhealthy load balancer and container health checks for that long after a task first starts (see [service definition parameters](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/service_definition_parameters.html)).

## Failure 4: a container health check that can't run

```json title="Task definition healthCheck"
{ "command": ["CMD-SHELL", "curl -f http://localhost:8080/healthz || exit 1"],
  "interval": 10, "timeout": 5, "retries": 3, "startPeriod": 10 }
```

The app was healthy, but `python:3.13-alpine` doesn't contain `curl`, so the check failed every time:

```text
(service hc-container-hc) (task f077…) failed container health checks.
stoppedReason: Task failed container health checks      healthStatus: UNHEALTHY
```

Three replacements later, the deployment failed. The same check written with Python's standard library, which is in the image, passed straight away:

```json
{ "command": ["CMD", "python", "-c", "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://localhost:8080/healthz', timeout=3).status == 200 else 1)"] }
```

**A health check command runs inside your image.** It can only use tools the image contains. Slim and distroless images often don't have `curl` or `wget`.

## The same mistakes in Kubernetes

| Pod | Result after about 5 minutes |
|---|---|
| Readiness probe on `/` (404) | **Never ready, 0 restarts.** Removed from Service endpoints, so it got no traffic, silently. Events: `Readiness probe failed: HTTP probe failed with statuscode: 404` |
| Liveness probe on `/health` (404) | **5 restarts**, exit code 137, of an app that was working fine. Events: `Container orders-api failed liveness probe, will be restarted` |
| 60-second startup, liveness probe only (3 failures × 5 s) | **5 restarts, never ready.** Killed every time before it finished starting. |
| 60-second startup, with a `startupProbe` (30 × 5 s) | **Ready, 0 restarts.** The startup probe held off liveness until the app was up. |

The liveness rows are the dangerous ones. A wrong liveness probe turns a healthy service into a restart loop, and a liveness probe that is too strict for startup means the app can never start at all.

## Designing health checks

1. **Check something real but local.** `/healthz` should prove the process can serve requests. Don't make it call the database: a database outage would then restart every replica, which doesn't help.
2. **Allow for startup.** On ECS, set `healthCheckGracePeriodSeconds` longer than the slowest normal start. On Kubernetes, use a `startupProbe` instead of a long `initialDelaySeconds`.
3. **Make liveness more forgiving than readiness.** Readiness can fail quickly: traffic just moves elsewhere. Liveness restarts the container, so only fail it when restarting would actually help.
4. **Use tools that are in the image** for container health checks.
5. **Read the reason code** before changing anything: `ResponseCodeMismatch`, `Timeout`, `failed container health checks` and `Readiness probe failed` all point to different fixes.

## Check yourself

<details>
<summary>Users report the service works, but the ECS service shows a failed deployment and tasks keep being replaced. How can both be true?</summary>

If every target is unhealthy, the ALB fails open and keeps sending traffic to all of them. Users get answers while the health checks fail and ECS keeps replacing tasks. Look at the target health reason code.

</details>

<details>
<summary>A Kubernetes pod shows 0 restarts and the app logs look fine, but it never receives traffic. Which probe do you check first?</summary>

The readiness probe. A failing readiness probe doesn't restart anything. It only removes the pod from the Service's endpoints. `kubectl describe pod` shows `Readiness probe failed`, and the EndpointSlice for the Service won't list the pod.

</details>
