---
title: Fargate task sizes, and what Fargate won't run
description: The CPU and memory pairs Fargate accepts, what a size that doesn't fit your container really costs, how EKS rounds Pods up, and the settings Fargate refuses, with the errors AWS returned.
sidebar:
  order: 1
  label: Task sizes and limits
atlas:
  type: lesson
  services: [Fargate, ECS, EKS]
  status: aws-verified
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-21
  level: beginner
  environment: aws
  aws_region: eu-west-2
  tested_with:
    - Amazon ECS RegisterTaskDefinition with requiresCompatibilities FARGATE
    - AWS CLI 2.41.2
  competencies:
    - fargate.sizing.task-sizes
    - fargate.limits.capabilities
  references:
    - title: AWS Fargate pricing (supported configurations)
      url: https://aws.amazon.com/fargate/pricing/
    - title: Amazon ECS task definition differences for Fargate
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/fargate-tasks-services.html
    - title: Understand Fargate Pod configuration details (Amazon EKS)
      url: https://docs.aws.amazon.com/eks/latest/userguide/fargate-pod-configuration.html
    - title: Simplify compute management with AWS Fargate (Amazon EKS)
      url: https://docs.aws.amazon.com/eks/latest/userguide/fargate.html
  known_limitations:
    - The errors come from registering ECS task definitions, which AWS validates without running anything. The EKS rounding was measured with seven Pods on EKS on Fargate on 2026-11-21 (evidence/eks-fargate in the repository); a 4 vCPU / 30 GiB Pod was also tried but its result wasn't captured.
    - The table of sizes is AWS's, from the Fargate pricing page. We registered every pair in it (77, including the 32 vCPU sizes) on 2026-11-21, and all were accepted.
---

On Fargate you don't pick a server, you pick a **task size**: a CPU and memory pair from a fixed list. You pay for that size for as long as the task runs, whatever your containers actually use. This page covers which sizes exist, what it costs when your container falls between two of them, and the settings Fargate refuses outright.

## The sizes Fargate offers

From the [Fargate pricing page](https://aws.amazon.com/fargate/pricing/), checked on 2026-11-21:

| CPU | Memory you can choose |
|---|---|
| 0.25 vCPU | 0.5 GB, 1 GB or 2 GB |
| 0.5 vCPU | 1 GB to 4 GB, in 1 GB steps |
| 1 vCPU | 2 GB to 8 GB, in 1 GB steps |
| 2 vCPU | 4 GB to 16 GB, in 1 GB steps |
| 4 vCPU | 8 GB to 30 GB, in 1 GB steps |
| 8 vCPU | 16 GB to 60 GB, in 4 GB steps |
| 16 vCPU | 32 GB to 120 GB, in 8 GB steps |
| 32 vCPU | 60 GB, 120 GB or 244 GB |

In a task definition, CPU is in units of 1/1,024 vCPU and memory is in MiB, so 0.5 vCPU with 1 GB is `"cpu": "512", "memory": "1024"`.

## What AWS says when a size doesn't exist

We registered task definitions that require Fargate with CPU and memory pairs from inside and outside the table. AWS checks the pair when you register, so nothing ran and nothing was billed:

| `cpu` | `memory` | Result |
|---|---|---|
| 256 | 512 | Accepted |
| 512 | 1024 | Accepted |
| 4096 | 30720 | Accepted (the most memory 4 vCPU allows) |
| 16384 | 122880 | Accepted (16 vCPU, 120 GB) |
| 256 | 4096 | Refused: 0.25 vCPU allows at most 2 GB |
| 1024 | 1536 | Refused: memory must be whole GB at this size |
| 2048 | 3072 | Refused: 2 vCPU needs at least 4 GB |
| 16384 | 131072 | Refused: 16 vCPU allows at most 120 GB |
| 32768 | 61440, 122880, 249856 | Accepted (32 vCPU with 60, 120 or 244 GB) |
| 32768 | 65536 | Refused: 32 vCPU allows only those three |
| 300 | 512 | Refused: CPU must be one of the listed values |

Every refusal had the same message, with the values filled in:

```text
An error occurred (ClientException) when calling the RegisterTaskDefinition operation: No Fargate configuration exists for given values: 2048 CPU, 3072 memory. See the Amazon ECS documentation for the valid values.
```

A third run also registered **every pair in the table above: all 77 were accepted.** The script that produced these, which cleans up after itself, is in the repository at `evidence/fargate-limits/reproduce.sh`, with its output in `run-2026-11-21.log`, `run-2026-11-21-2.log` and (with the full table and the 32 vCPU sizes) `run-2026-11-21-3.log`.

## What falling between two sizes costs

Say your container needs **0.3 vCPU and 600 MB** at peak. That doesn't fit 0.25 vCPU, so the smallest size that works is **0.5 vCPU with 1 GB**. At eu-west-2 prices (US$0.04656 per vCPU-hour and US$0.00511 per GB-hour, from the [cost estimator](/pricing/)), running all month (730 hours):

| Size | Monthly cost |
|---|---|
| 0.25 vCPU, 0.5 GB (too small) | about US$10.36 |
| **0.5 vCPU, 1 GB** (the smallest that fits) | **about US$20.72** |

A little over the line doubles the bill. Two things follow:

- **Measure before you size.** [Task memory and container memory on ECS](/ecs/task-memory/) shows how to see what a task really uses, and why the *task* size is what you pay for.
- **Check whether the extra is CPU or memory.** At 0.5 vCPU you can choose up to 4 GB for the same CPU price, so a memory-hungry container may need only a bigger memory value, not a bigger CPU.

## On EKS, Fargate picks the size for you

With EKS, you don't choose a task size. Fargate works it out from the Pod's requests ([Fargate Pod configuration](https://docs.aws.amazon.com/eks/latest/userguide/fargate-pod-configuration.html)):

1. It adds up the requests of the long-running containers (or takes the largest init container, if that's bigger).
2. It **adds 256 MB** of memory for the Kubernetes components on the node: the kubelet, kube-proxy and containerd.
3. It **rounds up** to the nearest size in the table above.

So a Pod requesting 0.25 vCPU and 512 MiB becomes 0.25 vCPU with 1 GB: the 256 MB overhead pushes it past 0.5 GB. The size you pay for is in the Pod's `CapacityProvisioned` annotation (`kubectl describe pod`), not in `kubectl get nodes`, which reports a larger node.

We ran Pods with different requests on EKS on Fargate and read that annotation:

| Pod requests | Plus 256 MB | `CapacityProvisioned` |
|---|---|---|
| none | | 0.25vCPU 0.5GB |
| 250m, 256Mi | 0.5 GB | 0.25vCPU 0.5GB |
| 250m, 512Mi | 0.75 GB | **0.25vCPU 1GB** |
| 250m, 1792Mi | 2 GB | 0.25vCPU 2GB |
| 500m, 1Gi | 1.25 GB | **0.5vCPU 2GB** (0.5 vCPU starts at 1 GB, in 1 GB steps) |
| 1, 1792Mi | 2 GB | 1vCPU 2GB |
| 1, 2Gi | 2.25 GB | **1vCPU 3GB** |

Every result matches the rule. The expensive cases are the ones where a round-number request, such as `2Gi`, lands just past a size once the 256 MB is added: that Pod pays for 3 GB. Requesting 1792Mi instead fits in 2 GB.

## Settings Fargate refuses

Fargate runs every task on its own isolated, AWS-managed host, so anything that would reach the host is refused. We tried three, with a valid 0.25 vCPU / 512 MiB size so that only the setting was wrong:

| Setting | AWS's response |
|---|---|
| `"privileged": true` | `Fargate requires that the 'privileged' setting be 'false' at the container level.` |
| A GPU in `resourceRequirements` | `Tasks using the Fargate launch type do not support GPU resource requirements.` |
| Adding the `SYS_ADMIN` capability | `SYS_ADMIN is not allowed on Fargate.` |

AWS documents the full list of task definition parameters that aren't valid on Fargate, including `gpu`, `privileged`, `ipcMode`, `links` and `placementConstraints` ([ECS differences](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/fargate-tasks-services.html)). On EKS, Fargate also doesn't support **DaemonSets**, privileged containers, `HostPort` or `HostNetwork`, and Fargate Pods run only in private subnets ([EKS on Fargate](https://docs.aws.amazon.com/eks/latest/userguide/fargate.html)).

**If you need any of these**, Fargate isn't the right capacity for that workload. Use EC2 capacity for ECS, or EKS nodes, for example with [EKS Auto Mode](/eks/auto-mode-first-deployment/). Agents that would run as a DaemonSet usually run as a sidecar container on Fargate instead. [Choosing an AWS container service](/architecture/choosing-a-service/) covers the wider decision.

## Check your own task definitions

To list the sizes your Fargate task definitions use, so you can compare them with what the tasks really need:

```bash
for td in $(aws ecs list-task-definitions --status ACTIVE --query 'taskDefinitionArns' --output text); do
  aws ecs describe-task-definition --task-definition "$td" \
    --query 'taskDefinition.[family, revision, cpu, memory, join(`,`, requiresCompatibilities)]' --output text
done | grep FARGATE
```
