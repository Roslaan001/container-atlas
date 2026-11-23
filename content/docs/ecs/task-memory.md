---
title: Task memory and container memory on ECS
description: An ECS task has a memory size, and each container in it can have a hard limit, a soft limit, or neither. What each one does on Fargate, measured, and how to choose.
sidebar:
  order: 8
  label: Task and container memory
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
    - Amazon ECS on AWS Fargate, X86_64, tasks of 0.25 vCPU / 512 MiB
    - python:3.13-alpine image, a worker that allocates memory 8 MiB at a time
    - AWS CLI 2.41.2
  competencies:
    - ecs.resources.task-memory
    - finops.rightsizing.defaults
    - fargate.sizing.task-sizes
  references:
    - title: Amazon ECS task definition parameters (task size, memory, memoryReservation)
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task_definition_parameters.html
    - title: Troubleshooting Amazon ECS OutOfMemoryError errors
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/out-of-memory.html
    - title: Amazon ECS task definition differences for Fargate
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/fargate-tasks-services.html
  known_limitations:
    - Measured twice on Fargate in eu-west-2, on 2026-11-20 and 2026-11-21, with the same results (evidence/ecs-task-memory in the repository). On the EC2 launch type, placement was measured on one t3.small container instance on 2026-11-21 (evidence/ecs-task-memory/ec2-placement.sh).
---

An ECS task definition has memory settings at **two levels**, and they do different things:

- **Task memory** (`memory` on the task): the total for every container in the task. On Fargate it's required, and it decides what you pay.
- **Container memory**, per container, optional:
  - `memory`: a **hard limit**. The container is killed if it goes over.
  - `memoryReservation`: a **soft limit**, the amount the container is expected to need.

Here's what each one actually does, measured with a worker that allocates memory 8 MiB at a time until something stops it.

## What we measured

Every task had **0.25 vCPU and 512 MiB** on Fargate.

| Container settings | Last line before the kill | What enforced it |
|---|---|---|
| `memory: 128` | `loaded batch 15 (120 MiB in memory)` | The container's **hard limit** |
| none | `loaded batch 63 (504 MiB in memory)` | The **task's** 512 MiB |
| `memoryReservation: 128` | `loaded batch 63 (504 MiB in memory)` | The **task's** 512 MiB. The soft limit stopped nothing |
| `memory: 256` and `memoryReservation: 128` | `loaded batch 31 (248 MiB in memory)` | The **hard limit** |
| worker: none; sidecar: `memory: 64` | `loaded batch 62 (496 MiB in memory)` | The **task**. The worker used everything the sidecar didn't |

Every worker stopped the same way:

```text
stopCode:  EssentialContainerExited
worker     exitCode=137  reason='OutOfMemoryError: container killed due to memory usage'
```

In the two-container task the sidecar stopped too, with `exitCode=137` and **no reason**: it didn't run out of memory itself, but the task ended when its essential worker died. Exit code 137 alone doesn't tell you a container ran out of memory; the `reason` does. See [Two containers, one exit code: 137](/incidents/exit-code-137/).

## Mistakes ECS catches for you

Two settings are rejected when you register the task definition:

```text
The 'memory' setting for container 'worker' is greater than for the task.
```

```text
No Fargate configuration exists for given values: 256 CPU, 4096 memory.
See the Amazon ECS documentation for the valid values.
```

Fargate only offers certain combinations of CPU and memory, listed in the [Fargate task definition differences](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/fargate-tasks-services.html).

## How each setting is enforced

- **Task memory** is a hard ceiling for the whole task. A container that pushes the task over it is killed with `OutOfMemoryError`, even if it has no limit of its own.
- **A container's `memory`** is a hard ceiling for that container alone. It's killed at its own limit even when the task has memory to spare. The 128 MiB worker died at 120 MiB in a 512 MiB task.
- **`memoryReservation`** is not a ceiling. On Fargate it limited nothing: the worker with a 128 MiB reservation ran to the task's limit. On the EC2 launch type, ECS uses it to decide how much of an instance's memory to set aside when placing tasks ([documentation](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task_definition_parameters.html)), which matters for packing, not for stopping a container. We measured it on one t3.small container instance with 1,913 MiB registered, placing tasks until ECS refused with `RESOURCE:MEMORY`:

  | Container settings | Tasks placed |
  |---|---|
  | `memoryReservation: 256` | 7 |
  | `memoryReservation: 256` and `memory: 1024` | 7 |
  | `memory: 1024` only | 1 |

  When both are set, the reservation decides how many fit and the hard limit decides when a container is killed.
- **Containers without their own hard limit share whatever the task has left.** One greedy container can take memory a sidecar needs, and when an essential container is killed, the whole task stops.

## How to choose

1. **Size the task** from what the containers really use at peak, plus headroom, in a valid Fargate combination. That's the number you pay for.
2. **Give the main container no hard limit, or a generous one**, so it can use the task's memory. A tight hard limit just kills it early while memory sits unused.
3. **Give sidecars a hard `memory` limit** (log routers, proxies, agents), so a leak in one can't take the main container's memory.
4. **Use `memoryReservation`** when you run on EC2 capacity and want ECS to pack tasks sensibly. On Fargate it doesn't protect anything.
5. **Watch for `OutOfMemoryError`** in the container `reason`, not just exit code 137.

## Related

- [Two containers, one exit code: 137](/incidents/exit-code-137/): telling an out-of-memory kill from a slow shutdown.
- [Set CPU requests and limits deliberately on EKS](/practices/eks-requests-limits/): the Kubernetes version of the same choices.
