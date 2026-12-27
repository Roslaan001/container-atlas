---
title: Tune load balancer health checks and draining for ECS
description: AWS's recommendations for health check intervals, thresholds and deregistration delay on ECS services, and what we measured when health checks were wrong.
atlas:
  type: practice
  services: [ECS]
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: intermediate
  environment: aws
  aws_region: eu-west-2
  tested_with:
    - Amazon ECS on AWS Fargate, platform version 1.4.0, behind an Application Load Balancer
  competencies:
    - ecs.diagnose.health-checks
    - ecs.deploy.graceful-shutdown
  references:
    - title: Optimize load balancer health check parameters for Amazon ECS (AWS best practice)
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/load-balancer-healthcheck.html
    - title: Optimize load balancer connection draining parameters for Amazon ECS (AWS best practice)
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/load-balancer-connection-draining.html
    - title: Amazon ECS service definition parameters (healthCheckGracePeriodSeconds)
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/service_definition_parameters.html
  known_limitations:
    - The failure-mode table cites observations from the AWS-verified health-checks incident captured on 2026-11-19 and 2026-11-21 in eu-west-2 (evidence/health-checks in the repository).
    - The 2026-12-26 AWS run measured the baseline 15-second target health interval and default 300-second deregistration delay. It did not measure a 5-second interval, a shortened delay, failure recovery, or long-request draining; the How to check CLI commands were documentation-reviewed.
---

## AWS guidance

From [Optimize load balancer health check parameters for Amazon ECS](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/load-balancer-healthcheck.html):

- The defaults are a **30-second** health check interval and a healthy threshold of **5**, so a target that becomes unhealthy and recovers takes **2 minutes 30 seconds** to be considered healthy again.
- A **newly registered** target needs only **one** successful health check, whatever the healthy threshold.
- If your service starts and stabilises in under 10 seconds, AWS suggests an interval of **5 seconds** and a healthy threshold of **2**, which brings the recovery check down to about 10 seconds. Because ALB defaults `HealthCheckTimeoutSeconds` to **5 seconds** and requires `HealthCheckTimeoutSeconds < HealthCheckIntervalSeconds`, lowering the interval to 5 seconds also requires lowering the timeout (for example, to 2–4 seconds).

From [Optimize load balancer connection draining parameters for Amazon ECS](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/load-balancer-connection-draining.html):

- The target group's **deregistration delay** (`deregistration_delay.timeout_seconds`) defaults to **300 seconds**. For services whose responses take under a second, AWS suggests **5 seconds**, but **not** for long-lived requests such as slow uploads or streaming.
- ECS sends the stop signal (`SIGTERM` by default) first and `SIGKILL` later. Applications should trap `SIGTERM`, stop accepting new requests and finish in-flight ones, so they exit without waiting for the kill.

## What we measured when health checks were wrong

From [Release day: the services that never become stable](/incidents/service-never-stable/), with a 10-second interval and thresholds of 2:

| Mistake | Target health | Outcome |
|---|---|---|
| Health check path returns 404 | `Target.ResponseCodeMismatch` | 3 tasks replaced, deployment failed |
| Security group doesn't allow the load balancer | `Target.Timeout` | 3 tasks replaced, deployment failed |
| 120-second startup, no grace period | `Health checks failed` (ECS service event) | 2 tasks replaced, then completed by luck |
| Same startup, `healthCheckGracePeriodSeconds: 180` | healthy | No replacements |

In the wrong-path (`catalog`) case, requests through the load balancer still returned HTTP 200 while every target was failing health checks, because an ALB fails open when no target is healthy and the task itself was reachable. Requests to the security-group-blocked service still timed out, and requests to the slow-starting service returned HTTP 502 until the process started listening.

## Baseline rollout verified in AWS

On 2026-12-26 in `eu-west-2`, a one-task Fargate service behind an ALB returned release 1, then returned release 2 after a rolling task-definition update. ECS reached steady state with one running task and the ALB target was healthy. The target group checked `/health` every 15 seconds with a 5-second timeout and thresholds of 2; its deregistration delay remained at the 300-second default. The task had no ECS container health check, so its container health status was `UNKNOWN`; the healthy result came from the ALB target group.

This baseline confirms routing and a normal rolling update. It did not measure failure recovery or long-request draining, so it does not establish the effect of tuning either setting. The [run notes and CloudFormation template](https://github.com/Roslaan001/container-atlas/blob/main/evidence/ecs-load-balancer-tuning/README.md) include the deployment details and cleanup command.

## How to apply

1. Use a dedicated health endpoint, such as `/healthz`, that proves the task can serve, without calling dependencies.
2. For fast-starting services, apply AWS's suggested interval and threshold. For slow starters, set `healthCheckGracePeriodSeconds` above the slowest normal startup instead of loosening the checks.
3. Set the deregistration delay from your longest normal request, not the 300-second default, and handle `SIGTERM` in the application. See [Handle SIGTERM in every container](/practices/handle-sigterm/).

## How to check

```bash
# Health check settings and deregistration delay for a service's target group
TG=$(aws ecs describe-services --cluster <cluster> --services <service> \
  --query 'services[0].loadBalancers[0].targetGroupArn' --output text)
aws elbv2 describe-target-groups --target-group-arns "$TG" \
  --query 'TargetGroups[0].[HealthCheckPath,HealthCheckIntervalSeconds,HealthCheckTimeoutSeconds,HealthyThresholdCount,UnhealthyThresholdCount]'
aws elbv2 describe-target-group-attributes --target-group-arn "$TG" \
  --query "Attributes[?Key=='deregistration_delay.timeout_seconds'].Value"
aws ecs describe-services --cluster <cluster> --services <service> \
  --query 'services[0].healthCheckGracePeriodSeconds'
```

## Trade-offs

Shorter intervals and thresholds detect failures faster but react to brief blips: a task that pauses for a few seconds, for example during garbage collection, can be marked unhealthy and replaced. A short deregistration delay speeds up deployments but cuts off long requests. Tune both from how your service actually behaves, measured under load.
