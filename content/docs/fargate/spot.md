---
title: Run interruptible work on Fargate Spot
description: How Fargate Spot interrupts a task, what a mixed capacity provider strategy really placed, and a measured graceful shutdown and replacement, on ECS.
sidebar:
  order: 2
  label: Fargate Spot
atlas:
  type: lesson
  services: [Fargate, ECS]
  status: aws-verified
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-21
  level: intermediate
  environment: aws
  aws_region: eu-west-2
  tested_with:
    - Amazon ECS on AWS Fargate and Fargate Spot, Linux x86_64, 0.25 vCPU / 512 MiB tasks
    - AWS CLI 2.41.2
  competencies:
    - fargate.spot.interruptions
  references:
    - title: Amazon ECS clusters for Fargate (Fargate and Fargate Spot capacity providers)
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/fargate-capacity-providers.html
    - title: AWS Fargate pricing (Fargate Spot)
      url: https://aws.amazon.com/fargate/pricing/
  known_limitations:
    - AWS has no way to trigger a real Fargate Spot interruption, so we stopped a Spot task with `ecs stop-task`, which sends the same SIGTERM and waits up to the container's stopTimeout. A real interruption records `stopCode` `SpotInterruption`; ours recorded `UserInitiated`.
    - One run of a four-task service. The split between Fargate and Fargate Spot and the replacement time may differ with other task counts and on another day.
---

Fargate Spot runs ECS tasks on spare AWS capacity at **up to a 70% discount** off the regular Fargate price ([pricing](https://aws.amazon.com/fargate/pricing/)). The catch: AWS can take the capacity back, with a two-minute warning. That suits work that can stop and be retried, and services with enough copies that losing one doesn't matter.

Fargate Spot is for **ECS only**, on Linux, on x86 or Arm ([pricing](https://aws.amazon.com/fargate/pricing/)). The Spot price changes gradually with supply and demand, and it isn't in the AWS Price List, so the [cost estimator](/pricing/) shows on-demand prices only.

## What an interruption does

From the [ECS documentation](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/fargate-capacity-providers.html), checked on 2026-11-21:

1. AWS sends a **task state change event** to Amazon EventBridge and a **SIGTERM** to the task, two minutes before it stops.
2. The container has until its `stopTimeout` to exit: 30 seconds by default, at most **120 seconds**. Then it gets SIGKILL.
3. A service tries to start a replacement **on Fargate Spot**, if there's capacity. **Fargate never falls back to on-demand** for you, so a service with only one task stays down until Spot capacity returns. When Spot capacity is short, new Spot tasks wait.

## What we measured

We ran a four-task service in eu-west-2 with this capacity provider strategy:

```bash
aws ecs create-service ... --desired-count 4 \
  --capacity-provider-strategy capacityProvider=FARGATE,base=1,weight=1 capacityProvider=FARGATE_SPOT,weight=3
```

`base=1` puts the first task on regular Fargate. After that, tasks are shared out 1 to 3 between Fargate and Fargate Spot. The cluster must list both capacity providers (`CapacityProviders: [FARGATE, FARGATE_SPOT]`).

**What it placed: 2 on Fargate and 2 on Fargate Spot**, not the 1 and 3 you might expect. With only three tasks left to share out after the base, the 1:3 weighting didn't divide evenly, and ECS placed one more on regular Fargate. Check what your own strategy places with your task counts:

```bash
aws ecs describe-tasks --cluster my-cluster --tasks $(aws ecs list-tasks --cluster my-cluster --service-name my-service --query taskArns --output text) \
  --query 'tasks[].[capacityProviderName]' --output text | sort | uniq -c
```

Then we stopped one Spot task the way an interruption does, with `aws ecs stop-task`, which sends SIGTERM and waits up to `stopTimeout` (120 seconds here). The container logs when it receives SIGTERM and spends 10 seconds finishing its work:

```text
14:08:42 started
14:09:05 SIGTERM received, finishing in-flight work
14:09:15 finished, exiting 0
```

| Time (UTC) | What happened |
|---|---|
| 14:09:05 | SIGTERM; the task starts stopping |
| 14:09:15 | The container finishes its work and exits with code 0 |
| 14:09:16 | The service starts a replacement, **on Fargate Spot again** |
| 14:09:35 | The service is back to four running tasks |
| 14:09:49 | ECS reports the stopped task as `STOPPED`, 44 seconds after SIGTERM |

The replacement started one second after the old task's container exited, and the service was whole again 20 seconds later. A second run the same day gave the same shape: the replacement started 6 seconds after the exit, again on Fargate Spot, the service was whole 19 seconds after that, and ECS reported the stopped task 45 seconds after SIGTERM. Your timings will depend on how long your image takes to pull and your application takes to start.

The script that produced this is in the repository at `evidence/fargate-spot/reproduce.sh`, with its output from both runs in `run-2026-11-21.log` and `run-2026-11-21-2.log`. It costs about one US cent and deletes everything it creates.

## Make your tasks interruption-safe

- **Handle SIGTERM.** Stop taking new work, finish or hand back what's in flight, and exit. [Handle SIGTERM in every container](/practices/handle-sigterm/) shows what happens when a container doesn't: it's killed mid-request after `stopTimeout`.
- **Set `stopTimeout` up to 120 seconds** if your work needs longer than the default 30 to finish. The two-minute warning is the most you'll get.
- **Keep a base on regular Fargate** for services that must stay up (`base=1` or more), and run enough copies that losing some doesn't matter. Don't run a single-task service only on Spot.
- **Make jobs retryable.** Batch-style work should checkpoint or be safe to run again from the start. AWS Batch can run jobs on Fargate Spot and retry them; see [the Batch section](/batch/).

## Know when it happens

Interruptions are task state change events with `stopCode` `SpotInterruption`. An EventBridge rule with this pattern catches them, for example to count them or alert when they spike:

```json
{
  "source": ["aws.ecs"],
  "detail-type": ["ECS Task State Change"],
  "detail": { "stopCode": ["SpotInterruption"] }
}
```

The stopped task's reason reads `Your Spot Task was interrupted.` in the ECS console and in `aws ecs describe-tasks`.
