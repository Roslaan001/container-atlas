---
title: Plan an EKS Auto Mode deployment and size its Pods
description: Connect Pod requests and limits to scheduling, runtime enforcement, and the first application rollout on EKS Auto Mode.
sidebar:
  order: 3
  label: First deployment and sizing
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: beginner
  environment: conceptual
  services: [EKS]
  competencies:
    - eks.deploy.auto-first
    - eks.resources.requests-limits
  references:
    - title: Kubernetes resource requests and limits
      url: https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/
    - title: EKS Auto Mode
      url: https://docs.aws.amazon.com/eks/latest/userguide/automode.html
    - title: Deploy a sample application on Amazon EKS
      url: https://docs.aws.amazon.com/eks/latest/userguide/sample-deployment.html
    - title: Amazon EKS pricing
      url: https://aws.amazon.com/eks/pricing/
  known_limitations:
    - Conceptual planning guide reviewed against Kubernetes and AWS documentation without live AWS execution; hands-on execution is in the linked EKS Auto Mode lab.
---

An EKS deployment has two related decisions: what resources each Pod asks for, and how the cluster supplies nodes that can run those Pods. EKS Auto Mode can provision compute when Pods cannot fit on available nodes, but it still needs realistic resource requests and a valid workload specification.

## Requests influence placement; limits constrain runtime

For each container, a **CPU or memory request** is the amount Kubernetes uses when deciding whether a node has room to schedule the Pod. A **limit** is the upper bound enforced while the container runs.

| Resource | Request | Limit |
|---|---|---|
| CPU | Used for scheduling and relative CPU shares | The container can be throttled when it tries to use more than its limit |
| Memory | Used for scheduling and node capacity accounting | Exceeding the limit can cause the container to be terminated with an out-of-memory result |

Requests that are much larger than steady use can leave capacity stranded and cause Pods to remain Pending. Requests that are too small can overpack nodes. Limits that are too low can throttle CPU-bound work or kill memory-heavy work. Start with measurements or a defensible estimate, then adjust from observed workload behavior.

## Understand the first rollout on Auto Mode

The first application path is:

1. Create or select an EKS Auto Mode cluster and configure access for `kubectl`.
2. Apply a Deployment with a container image, replicas, and resource requests and limits.
3. Expose it with a Service or an ingress path appropriate to the application.
4. Watch Pod events and node placement. If no existing node can fit a Pod, Auto Mode can provision capacity; that takes time, and the Pod may remain Pending while it happens.
5. Roll out a new image, check readiness and user traffic, then remove the application and any AWS resources created for the exercise.

Do not treat `Pending` as an application crash. Read Pod events to distinguish insufficient schedulable resources, placement constraints, image pulls, and networking. Once a Pod is running, compare its actual use with its requests and limits before right-sizing it.

The [EKS Auto Mode first deployment lab](/eks/auto-mode-first-deployment/) demonstrates cluster creation, traffic exposure, rollout behavior, and cleanup in AWS. The [Kubernetes workloads lesson](/eks/workloads/) covers Deployments and Services in more depth.
