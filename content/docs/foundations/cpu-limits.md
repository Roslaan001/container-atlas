---
title: CPU limits and throttling
description: A CPU limit never crashes anything. It makes work take longer, in ways that are easy to miss. Measured locally, on EKS and on Fargate, where the container can't even see its own limit.
sidebar:
  order: 6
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
    - Amazon EKS 1.37 with EKS Auto Mode, c6a.large node (2 vCPU), cgroup v2
    - Amazon ECS on AWS Fargate, platform version 1.4.0, cgroup v1
    - Podman 6.1.3 on a 12-CPU laptop, cgroup v2
    - python:3.13-alpine
  competencies:
    - foundations.resources.cpu-throttling
  references:
    - title: Control Group v2, CPU controller (cpu.max, cpu.stat)
      url: https://docs.kernel.org/admin-guide/cgroup-v2.html
    - title: Kubernetes, resource management for pods and containers
      url: https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/
    - title: Amazon ECS task definition parameters (task size)
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task_definition_parameters.html
    - title: Best practices for Amazon ECS task sizes (AWS best practice)
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/capacity-tasksize.html
  known_limitations:
    - Each measurement was repeated three times; the tables show the second and third runs (the first includes warm-up). Absolute times depend on the processor, which varied between Fargate tasks of the same size.
    - Laptop numbers aren't used. On our laptop (Intel Core i7-8850H, `powersave` governor) the same work cost between 0.72 and 1.15 s of CPU from run to run even without a limit, and throttled runs fell in the same range, so it was the machine varying, not the limit (evidence/cpu-throttling/laptop-2026-11-21.txt).
    - Why parallel workers cost more CPU time than the same work done one at a time was measured on Fargate on 2026-11-21 (evidence/cpu-throttling/workers-2026-11-21.log); see "Parallelism hits the limit faster".
---

[What a container actually is](/foundations/what-is-a-container/) showed the asymmetry: **too little memory kills, too little CPU slows down.** This lesson measures the slowing down, because it is the harder failure to notice. Nothing restarts, nothing logs an error, and dashboards look fine.

The [ECS best practices for task sizes](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/capacity-tasksize.html) put it in one line: using more CPU than a limit "results in throttling", while using more memory "results in your container being stopped". The same page recommends load testing to choose sizes, because the right values depend on the application.

## The experiment

`work.py` runs a fixed amount of pure CPU work and reports how long it took (wall time), how much CPU it actually used, and the cgroup's throttling counters. On EKS, each pod ran **alone** on a 2-vCPU `c6a.large` node, so that pods didn't compete. An earlier attempt that ran them all at once gave misleading results.

## On Kubernetes: limits become throttling

| Pod CPU limit | `cpu.max` inside the container | Wall time | CPU used | Throttled periods |
|---|---|---|---|---|
| 1 | `100000 100000` | 0.51 s | 0.51 s | 0 of 5 |
| 500m | `50000 100000` | 1.0 s | 0.51 s | 10 of 10 |
| 250m | `25000 100000` | 2.0–2.1 s | 0.52 s | 15–17 of 20 |

The work needs about half a second of CPU. A limit of `250m` means 25 ms of CPU time in every 100 ms period. Once the process has used its 25 ms, it's **paused until the next period starts**. The same work takes four times as long, and `cpu.stat` counts every period in which that happened as throttled.

The CPU used is the same in every row, so the work didn't get harder; it just had to wait. That's why CPU utilisation alone can't show you throttling: a throttled pod can look like it's barely using any CPU.

### Parallelism hits the limit faster

The same `1` CPU limit with **four** worker processes:

```text
cpu.max=100000 100000  workers=4 wall= 2997 ms  cpu_used= 3005 ms  periods= 30 throttled_periods= 30 throttled_time= 744 ms
```

With one worker, the 1-CPU limit never throttled. With four processes running at once, the container burned through its 100 ms of CPU per period in less than 100 ms of real time and was throttled in **every** period. A multi-threaded application (a JVM, a Go service, a Node.js worker pool) behaves the same way: its average CPU use can look fine while every period ends in a stall.

Notice that four workers used **3.0 s** of CPU, although each does the work that took one worker 0.51 s: 4 × 0.51 is 2.04 s. The extra half comes from the hardware. On these machines the two CPUs a container sees are two **hyperthreads of one physical core**, and two busy hyperthreads share that core, so each gets its work done more slowly and is billed more CPU time for it. We measured it in one 1-vCPU Fargate task, where `/sys/devices/system/cpu` showed `cpu0` and `cpu1` as siblings on core 0:

| Workers | Spread over both CPUs | Pinned to one CPU |
|---|---|---|
| 1 | 0.36 s of CPU | 0.36 s |
| 2 | 1.05 s | 0.71 s |
| 4 | 2.03–2.12 s | 1.40 s |

Pinned to one CPU, cost grows exactly with the work. Spread over both hyperthreads, the same work costs about **1.5×** as much CPU, and because a 1-vCPU task gets one CPU-second per second in total, it also takes about 1.5× as long. The EKS run above shows the same ratio: 3.0 s against 2.04 s. On a small task or a tight limit, **more busy processes than vCPUs you pay for makes the work slower, not faster.**

## On Fargate: the limit is invisible from inside

The same script on Fargate, with no container-level CPU limit, only the task size:

| Task size | Wall time (1 worker) | `nproc` | Container's CPU quota | Throttled periods |
|---|---|---|---|---|
| 0.25 vCPU | 2.4 s | **2** | `-1` (none) | **0** |
| 0.5 vCPU | 1.2 s | **2** | `-1` | **0** |
| 1 vCPU | 0.58 s | **2** | `-1` | **0** |

The work clearly ran at the speed of the task size: four times slower at 0.25 vCPU. But **from inside the container, nothing showed it**. Fargate (on platform version 1.4.0, with cgroup v1) gave the container no CPU quota of its own, and its throttling counters stayed at zero. The task size is enforced outside the container's view.

Two more things every Fargate user should know:

- **`nproc` reported 2 in every task**, from 0.25 to 2 vCPU. Runtimes that size thread pools or worker counts from the visible CPU count (the JVM, Go's `GOMAXPROCS`, Gunicorn and Node.js worker formulas) will start more threads than a 0.25-vCPU task can run. Set the worker count explicitly.
- **The processor varied.** Tasks of the same size ran on an Intel Xeon Platinum 8259CL, an Intel Xeon 6975P-C and an AMD EPYC 9R14 in our runs. Per-request CPU time, and therefore latency, can differ between two identical tasks.

On Fargate, look at task-level metrics instead: CloudWatch's `CPUUtilization` for the service or task, or Container Insights. A task pinned at 100% of a small size is the Fargate equivalent of a throttled pod.

## On EKS, `nproc` doesn't see limits either

Every pod on the 2-vCPU node also reported `nproc` = 2, including the one limited to `250m`. The same advice applies: configure concurrency from the limit, not from what the runtime detects.

## Requests, limits and task sizes

| Platform | Setting | Effect |
|---|---|---|
| Kubernetes | `resources.requests.cpu` | Scheduling: the node must have this much unreserved CPU. Also the relative share under contention. |
| Kubernetes | `resources.limits.cpu` | A hard ceiling, enforced by throttling (`cpu.max`). |
| ECS on Fargate | Task `cpu` (256 = 0.25 vCPU) | The task's size, enforced by Fargate. Also what you pay for. |
| ECS | Container `cpu` | A relative share between containers in the same task. |

Some teams leave CPU limits off in Kubernetes and rely on requests, so that pods can use idle CPU on the node. That avoids throttling at the cost of less predictable performance when the node gets busy. Whichever you choose, choose it deliberately, and measure throttling rather than guessing.

## How to check

```console
# Inside a Linux container with cgroup v2 (EKS, Docker, Podman):
cat /sys/fs/cgroup/cpu.max      # quota and period, or "max"
cat /sys/fs/cgroup/cpu.stat     # nr_periods, nr_throttled, throttled_usec

# Kubernetes, from outside: container_cpu_cfs_throttled_periods_total
# and container_cpu_cfs_periods_total, if you collect cAdvisor metrics.
```

A throttled ratio (`nr_throttled / nr_periods`) that stays high under normal load means the limit is too low for how the application uses CPU, or its concurrency is set too high for the limit.

## Check yourself

<details>
<summary>A Kubernetes service has a 500m CPU limit. Its CPU usage graph shows 40% of the limit on average, but p99 latency is terrible. Can CPU still be the problem?</summary>

Yes. Averages hide bursts. If the service handles a burst with several threads at once, it can use its 50 ms quota early in a period and then stall for the rest of it. Check `nr_throttled / nr_periods` (or the cAdvisor throttling metrics). If most periods are throttled, raise the limit, reduce concurrency, or remove the limit and rely on requests.

</details>

<details>
<summary>A Node.js API on a 0.25 vCPU Fargate task is slow under load, and the process reports 2 CPUs. What do you change first?</summary>

Don't size anything from the reported CPU count. Run one worker per vCPU you actually pay for, so one at 0.25 vCPU, and scale out with more tasks, or move to a larger task size. Then compare task-level `CPUUtilization` before and after.

</details>
