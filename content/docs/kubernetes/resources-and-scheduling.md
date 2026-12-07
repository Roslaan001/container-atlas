---
title: Kubernetes resources and scheduling
description: Understand requests, limits and placement controls used by the Kubernetes scheduler and runtime.
sidebar:
  order: 5
atlas:
  type: lesson
  status: draft
  last_reviewed: 2026-12-07
  level: intermediate
  environment: conceptual
  competencies: [kubernetes.scheduling.resources]
  references:
    - title: Resource management for Pods and containers
      url: https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/
    - title: Assign Pods to Nodes
      url: https://kubernetes.io/docs/concepts/scheduling-eviction/assign-pod-node/
    - title: Taints and Tolerations
      url: https://kubernetes.io/docs/concepts/scheduling-eviction/taint-and-toleration/
    - title: Topology Spread Constraints
      url: https://kubernetes.io/docs/concepts/scheduling-eviction/topology-spread-constraints/
  known_limitations:
    - Resource enforcement, defaulting and scheduler behavior can vary by resource type and Kubernetes version; consult current version documentation.
---

## Learning objectives

- Explain how requests influence placement and how limits constrain runtime use.
- Read a Pending Pod's scheduling events and node capacity.
- Recognize node selectors, affinity, taints/tolerations and topology spread as placement controls.

## Requests and limits

A container's **request** is used by the scheduler when deciding whether a node has allocatable capacity; it is not a reservation of dedicated hardware. A **limit** is an upper bound enforced by runtime/kernel mechanisms for supported resources. CPU can be throttled; memory pressure can lead to termination. Missing or inaccurate values make placement and capacity planning less reliable.

```yaml
resources:
  requests:
    cpu: "250m"
    memory: "128Mi"
  limits:
    cpu: "1"
    memory: "256Mi"
```

This is a sample starting point only. It is not a sizing recommendation. Measure workload behavior, understand namespace defaults/quotas, and test under representative load. `kubectl describe pod` often shows events such as insufficient CPU or memory when a Pod cannot schedule.

## Placement controls

Node selectors and required node affinity can constrain placement to labeled nodes. Preferred affinity expresses a preference rather than an absolute requirement. Taints repel Pods unless a Pod tolerates them; a toleration permits scheduling but does not force placement there. Topology spread constraints can distribute replicas across domains when labels and eligible capacity support it. Pod disruption budgets limit some voluntary disruptions; they do not make a workload available if it has too few healthy replicas.

## Troubleshooting and exercise

For a Pending Pod, inspect events, requests, node allocatable values, taints, selectors and affinity. For high latency or OOM termination, compare observed CPU/memory with requests/limits and application signals. Avoid raising limits blindly; that can move pressure to the node or increase cost.

Exercise: apply an intentionally oversized request to a disposable local Pod and use its scheduling event to explain why it remains Pending. Then restore a small request and verify placement. Confirm context and namespace before applying or deleting.

Next: [security and RBAC](/kubernetes/security-and-rbac/).
