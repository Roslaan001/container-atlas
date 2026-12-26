---
title: Coordinate Fargate Spot interruption draining
description: Align interruption notices, application shutdown, ECS task stop timeouts, and load balancer target draining to protect in-flight requests.
sidebar:
  order: 3
  label: Spot draining and traffic
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: advanced
  environment: conceptual
  services: [Fargate, ECS]
  competencies:
    - fargate.spot.interruption-draining
  references:
    - title: Amazon ECS task state change events
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/ecs_task_events.html
    - title: Fargate Spot capacity providers
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/fargate-capacity-providers.html
    - title: Amazon ECS task definition stopTimeout parameter
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task_definition_parameters.html
    - title: Modify target group attributes for your Application Load Balancer
      url: https://docs.aws.amazon.com/elasticloadbalancing/latest/application/edit-target-group-attributes.html
  known_limitations:
    - Conceptual guide reviewed against AWS documentation; real Fargate Spot interruptions cannot be triggered on demand, so local validation relies on controlled stops and production interruption telemetry.
---

Fargate Spot can reclaim capacity with a two-minute interruption notice. ECS emits a task state change event and sends the container a termination signal. In that short window, the application must stop taking new work, the load balancer must stop routing new requests to the task, and in-flight work must finish or be handed off.

## Coordinate the three clocks

The outcome depends on three independently configured behaviors:

1. **Application shutdown:** on `SIGTERM`, stop accepting new requests and finish or safely abandon in-flight work.
2. **ECS stop timeout:** give the process enough time to exit cleanly; after the timeout, ECS can force termination.
3. **Target deregistration delay:** allow the load balancer to drain requests already sent to the target.

The available interruption window is finite. Choose a drain delay and application shutdown time that fit inside it, with enough margin for scheduling and log flushing. A target group configured to wait longer than the interruption window cannot keep a Spot task alive after AWS reclaims its capacity.

## Build a failure-resistant sequence

- Subscribe to the ECS task state change event and use it for observability or coordination; do not rely on it as extra execution time.
- Make the application handle `SIGTERM` and test the real entrypoint so the signal reaches the process.
- Set the task's stop timeout to cover the measured shutdown duration, within the platform's supported maximum.
- Set the target group's deregistration delay to cover the normal in-flight request duration while staying inside the interruption budget.
- Keep the service able to replace interrupted tasks, and ensure work is retryable or checkpointed when it cannot finish in time.

After a controlled stop, compare the event time, target health, application shutdown logs, task stop time, and replacement readiness. The [Fargate Spot lesson](/fargate/spot/) explains interruption behavior; the [Spot drain incident](/incidents/fargate-spot-interruption-drain/) illustrates how to investigate Spot interruption timing, draining, and error evidence before assigning cause.
