---
title: Right-size container resources from workload evidence
description: Compare a bounded workload evidence packet with configured requests and limits, estimate headroom and a scenario-only capacity index, and plan a safe validation.
sidebar:
  order: 26
atlas:
  type: practice
  services: [Containers, Kubernetes, Amazon ECS]
  status: reviewed
  review_mode: sole-maintainer
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-22
  level: intermediate
  environment: simulated
  competencies:
    - finops.rightsizing.defaults
    - foundations.resources.cpu-throttling
    - foundations.resources.memory-limits
  references:
    - title: Kubernetes, Resource Management for Pods and Containers
      url: https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/
    - title: Amazon EKS Best Practices Guide, Compute and Autoscaling
      url: https://docs.aws.amazon.com/eks/latest/best-practices/cost-opt-compute.html
    - title: Amazon ECS task definition parameters
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task_definition_parameters.html
    - title: Amazon ECS service utilization metrics
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/service_utilization.html
    - title: Container Insights for Amazon EKS
      url: https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/ContainerInsights.html
    - title: AWS Compute Optimizer recommendations for ECS services on Fargate
      url: https://docs.aws.amazon.com/compute-optimizer/latest/ug/view-ecs-recommendations.html
  known_limitations:
    - All names and measurements in this offline packet are constructed for practice; they are not captured from a Container Atlas run, AWS account, customer environment, or production service.
    - The packet describes one seven-day staging window and one stated traffic-growth estimate. It does not establish a representative production window, predict node packing, or determine an AWS bill.
    - The exercise is self-assessed. It does not run a workload, change resource settings, or independently verify a competency.
    - The sole registered maintainer reviewed this page; independent review is not yet available.
  assessment:
    mode: scenario
    objective: Recommend container CPU and memory requests and limits from a bounded evidence packet while preserving service objectives, explaining capacity and cost trade-offs, and stating what must be validated before rollout.
    task: |
      Review the simulated seven-day evidence below for a three-replica containerized API. Compare the current and proposed requests and limits with measured use, latency, errors, and throttling. Recommend whether to keep, adjust, or stage a resource change. Calculate the supplied capacity index, explain the headroom and risk, and name the additional evidence and rollback signals you would require before changing a real service.
    acceptance_criteria:
      - Separate supplied scenario facts from assumptions; do not claim that the packet was measured by Container Atlas or represents production.
      - Compare the current and candidate CPU and memory requests with p95, p99, and peak use, and state the headroom for the candidate.
      - Explain that requests influence scheduling and capacity accounting while CPU and memory limits have separate runtime effects; do not treat a request as a hard limit.
      - Calculate the scenario capacity index for the current and candidate request and state why it is not a cloud price or guaranteed bill reduction.
      - Decide whether the seven-day window supports a change under the stated 30% growth estimate; identify at least one missing observation or workload case.
      - Give a staged validation and rollback plan using user-facing latency/errors, CPU throttling, memory pressure or OOM events, and placement or node-capacity signals where available.
      - Keep the result self-assessed and avoid claiming production sizing, AWS verification, or independently demonstrated competency.
    evidence: explanation
    evaluation: self-assessed
---

## Scenario

The **Atlas Checkout API** runs three identical replicas. The team wants to reduce its scheduled resource footprint before expected growth, but the service must continue meeting its request objective. You are reviewing a proposal; you are not changing a running service.

**This is a deterministic simulated exercise.** Every measurement and rate below is supplied scenario data, not a real trace or a Container Atlas benchmark. Complete it offline. It creates no cloud resources and needs no AWS account, credentials, container runtime, or external service.

## Optional AWS run overview

This overview describes how to validate a right-sizing change against an **existing non-production service**. It does not use the scenario values below as AWS measurements, create a sample workload, or provision resources. Use an approved environment and its normal deployment and rollback process.

1. **Choose a service and agree on guardrails.** Record its current CPU and memory requests/reservations and limits, replica or task count, scaling rules, latency and error objectives, and the rollback owner. Prefer a service with a representative workload and an established way to restore its previous task definition or workload manifest.
2. **Capture a baseline before changing settings.** Keep a representative traffic window that includes known busy periods and background jobs. Record CPU and memory distributions alongside latency, errors, restarts or OOM events, throttling, desired and ready replicas/tasks, and placement failures. Note gaps in the workload or telemetry instead of filling them with estimates.
3. **Use the right AWS signals.** ECS publishes service-level CPU and memory utilization metrics to CloudWatch at one-minute resolution; these are service averages, so use per-task detail when aggregate values could hide an outlier. Container Insights provides additional task-level detail and has separate monitoring charges. For EKS, use the cluster's existing metrics pipeline; CloudWatch Container Insights can expose cluster, node, and pod views, and its collection has CloudWatch charges. Check the current pricing and the account's telemetry configuration before enabling extra collection.
4. **Make one bounded change through the normal release path.** Change a request or reservation in a controlled step and preserve the existing limit initially unless workload evidence supports changing it too. Keep service scaling settings separate from per-container sizing so that a change in task or pod count does not obscure the effect of the resource change.
5. **Compare against guardrails and roll back on impact.** Observe the same service and workload signals after deployment. Stop and restore the previous configuration if latency or errors breach the service objective, memory pressure or OOM events appear, CPU throttling materially worsens, or tasks/pods cannot schedule. Keep the before/after window, configuration revisions, and rollback result with the decision.

AWS Compute Optimizer recommendations can be one input for ECS services on Fargate when its data requirements are met. Treat a recommendation as a prompt to compare evidence, not as a substitute for the service's objectives, workload coverage, or a staged change. This optional overview itself is not an AWS test run and does not change this page's `draft` status.

## Current configuration

The current per-replica settings are:

| Resource | Request | Limit |
|---|---:|---:|
| CPU | 1,500 millicores | 2,000 millicores |
| Memory | 1,536 MiB | 2,048 MiB |

The three-replica Deployment therefore requests 4,500 millicores and 4,608 MiB in total. The proposal is to lower each replica's request to **1,000 millicores CPU and 1,280 MiB memory**, while leaving both limits unchanged during the first validation.

The product team expects request volume to grow by roughly **30% next quarter**. This estimate is not a measured load test and the usage percentiles below must not be multiplied by 1.3 as if scaling were linear.

## Seven-day staging evidence packet

The source team says the staging window included weekday and weekend traffic, normal background jobs, and a short import peak. The packet gives per-replica percentiles from that window:

| Signal | p50 | p95 | p99 | Peak |
|---|---:|---:|---:|---:|
| CPU use | 440m | 720m | 850m | 910m |
| Memory use | 650 MiB | 920 MiB | 1,000 MiB | 1,080 MiB |
| Request latency | 118 ms | 178 ms | 238 ms | 296 ms |

Additional observations:

- The service objective is **p95 request latency at or below 250 ms** and **at least 99.9% successful requests**.
- The seven-day window reports **99.96% successful requests**. The import window reports p95 latency of 224 ms and p99 latency of 296 ms.
- CPU throttling was reported in 0.4% of periods overall and 1.8% of periods during the import window. The packet does not include raw cgroup counters or the precise collection method.
- No OOM termination or container restart was reported during the window.
- The team has not supplied the distribution of request types, longer-term seasonal peaks, node fragmentation, other workloads sharing the nodes, or an independently checked source query.

Treat missing details as missing evidence. For example, a low overall throttling percentage does not by itself show whether throttling affected the request tail, and a memory peak below the current limit does not prove that every production peak is represented.

## Scenario-only capacity index

For this exercise only, compare requests using this fictional planning index:

- Every **100m of CPU request** costs 1 capacity point per replica.
- Every **128 MiB of memory request** costs 1 capacity point per replica.

The index is supplied to make relative request changes calculable. It is not an AWS price, a Kubernetes billing rule, or a prediction of node count. Real infrastructure cost depends on the platform, node shapes, packing, other workloads, scaling behavior, and provider billing.

Calculate the current and proposed points for one replica and all three replicas. Then explain what that arithmetic can and cannot tell the team about its bill.

## Your decision

Write a short recommendation that answers:

1. What are the proposed CPU and memory requests relative to p95, p99, and peak use? How much headroom remains at the reported peaks?
2. Does the evidence support the proposal as-is, a smaller step, or no change yet? Explain how the 30% growth estimate changes your confidence without applying an unsupported linear forecast.
3. What would you do with CPU and memory **limits** during the first staged change, and why? Account for CPU throttling and possible memory termination separately.
4. Which missing observation, workload mix, or raw signal would most improve the decision?
5. What staged rollout, success signals, stop condition, and rollback would you use? Include how you would distinguish service-level scaling from available node capacity if the placement becomes constrained.

There is no single configuration that can be proven correct from this packet. A sound answer may keep the current request until the growth estimate and telemetry are better supported. Explain the evidence behind the choice rather than optimizing for the smallest index.

## Review your answer

Check that your recommendation:

- distinguishes typical use, tail use, peak use, requests, and limits;
- includes the service objective and error signal, not just average CPU;
- uses the capacity index only as a relative scenario calculation;
- names evidence needed before a production change;
- gives a rollback decision based on user impact and resource signals; and
- labels the result as self-assessed scenario reasoning, not a test run or verified rightsize.

For platform-specific implementation details, review [Kubernetes resource management](/kubernetes/resources-and-scheduling/), [CPU limits and throttling](/foundations/cpu-limits/), [EKS requests and limits](/practices/eks-requests-limits/), and [ECS task memory](/ecs/task-memory/).
