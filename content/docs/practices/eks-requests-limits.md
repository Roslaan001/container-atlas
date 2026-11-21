---
title: Set CPU requests and limits deliberately on EKS
description: AWS's EKS guidance on sizing requests and limits, and what a CPU limit actually does to your application's speed.
atlas:
  type: practice
  services: [EKS]
  status: draft
  last_reviewed: 2026-11-20
  level: intermediate
  environment: aws
  aws_region: eu-west-2
  tested_with:
    - Amazon EKS 1.37 with EKS Auto Mode, c6a.large node
  competencies:
    - foundations.resources.cpu-throttling
    - eks.resources.requests-limits
  references:
    - title: Compute and Autoscaling (Amazon EKS Best Practices Guide, cost optimization)
      url: https://docs.aws.amazon.com/eks/latest/best-practices/cost-opt-compute.html
    - title: Kubernetes, resource management for pods and containers
      url: https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/
  known_limitations:
    - Each measurement was repeated three times with one pod at a time on the node. The AWS guidance was checked against the AWS page on the date above. The page stays in draft until a second person reviews it.
---

## AWS guidance

From [Compute and Autoscaling](https://docs.aws.amazon.com/eks/latest/best-practices/cost-opt-compute.html) in the Amazon EKS Best Practices Guide:

- **Requests should align with actual utilisation.** Requests that are too high leave unused capacity, which is a large factor in total cluster cost.
- **Every container in a pod**, including sidecars, should have its own requests and limits, so that the pod's totals are accurate.
- Find the point where your application's performance degrades (its saturation point) and adjust requests and limits accordingly. Tools such as Goldilocks, KRR and Kubecost estimate requests and limits; the Vertical Pod Autoscaler can adjust them.

## Evidence

From the [CPU limits lesson](/foundations/cpu-limits/): the same half-second of CPU work, one pod at a time on a 2-vCPU node.

| CPU limit | Wall time | Periods throttled |
|---|---|---|
| 1 | 0.51 s | none |
| 500m | 1.0 s | every period |
| 250m | 2.0–2.1 s | most periods |

The CPU used was the same every time. A limit doesn't make work cheaper; it makes it **wait**, and that shows up as latency, not errors. Every pod reported 2 CPUs (`nproc`), whatever its limit, so runtimes that size thread pools from the CPU count will start more threads than the limit allows.

## How to apply

1. Set **requests** from measured usage under realistic load. They drive scheduling and node costs.
2. Decide **limits** deliberately. A CPU limit protects neighbours but throttles bursts. Some teams set none and rely on requests; if you set one, leave headroom above the request.
3. Configure **concurrency** (worker processes, thread pools, `GOMAXPROCS`) from the limit, not from what the runtime detects.
4. Watch **throttling**, not just utilisation.

## How to check

```bash
# Requests and limits per container
kubectl get pods -n <ns> -o custom-columns='POD:.metadata.name,CPU_REQ:.spec.containers[*].resources.requests.cpu,CPU_LIM:.spec.containers[*].resources.limits.cpu,MEM_REQ:.spec.containers[*].resources.requests.memory,MEM_LIM:.spec.containers[*].resources.limits.memory'
# Throttling, from inside a container
kubectl exec <pod> -- cat /sys/fs/cgroup/cpu.stat
```

A high `nr_throttled / nr_periods` ratio under normal load means the limit is too low for how the application uses CPU.

## Trade-offs

Requests set too low pack pods tightly and risk contention; too high and you pay for idle capacity. Limits set too low throttle; none at all lets one noisy pod slow its neighbours. There's no universal answer: measure and revisit.
