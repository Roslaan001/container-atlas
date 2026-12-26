---
title: Kubernetes resources and scheduling
description: Understand requests, limits and placement controls used by the Kubernetes scheduler and runtime.
sidebar:
  order: 5
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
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
    - title: Node Allocatable
      url: https://kubernetes.io/docs/tasks/administer-cluster/reserve-compute-resources/#node-allocatable
    - title: Pod disruptions
      url: https://kubernetes.io/docs/concepts/workloads/pods/disruptions/
  known_limitations:
    - The example resource block and exercise steps were reviewed against Kubernetes documentation rather than executed in a recorded local cluster run.
    - Resource enforcement, defaulting and scheduler behavior can vary by resource type and Kubernetes version; consult current version documentation.
---

You should know how to read a Pod manifest and inspect a Pod in your disposable local cluster.

## Learning objectives

- Explain how requests influence placement and how limits constrain runtime use.
- Read a Pending Pod's scheduling events and node capacity.
- Recognize node selectors, affinity, taints/tolerations and topology spread as placement controls.

## Requests and limits

The scheduler uses a Pod's **requests** to decide whether it fits on a node. It compares the requested amount plus requests already assigned to that node with the node's **allocatable** CPU and memory. A node can show low current usage and still have too little unallocated capacity for the new request. At runtime, a CPU **limit** can cause throttling. A memory limit is enforced reactively, and exceeding it can result in an out-of-memory kill. If you specify a limit without a request for that resource, Kubernetes API defaulting sets the request equal to the limit during Pod creation—before admission controllers such as LimitRanger run—overriding any namespace `LimitRange` `defaultRequest`.

This example belongs under a container entry at `spec.containers[].resources`. Here `250m` means a quarter of a CPU and `128Mi` means 128 mebibytes.

```yaml
resources:
  requests:
    cpu: "250m"
    memory: "128Mi"
  limits:
    cpu: "1"
    memory: "256Mi"
```

Use representative load and check namespace defaults and quotas before choosing requests and limits for an application. For a Pod that cannot schedule, look for a `FailedScheduling` event in `kubectl describe pod` and check the resources of already assigned workloads in `kubectl describe node`.

## Placement controls

- `nodeSelector` and required node affinity constrain placement to matching nodes. Preferred node affinity influences the scheduler's choice among eligible nodes.
- A `NoSchedule` taint excludes Pods without a matching toleration. A matching toleration removes that restriction, and other scheduling rules still apply.
- Topology spread constraints use labels such as zone or hostname to spread matching Pods. The policy can either prevent scheduling or express a preference when a placement would exceed the allowed skew.
- A PodDisruptionBudget constrains voluntary evictions that go through the Eviction API, such as during a typical node drain. It does not choose a node or prevent involuntary disruption.

## Troubleshooting and exercise

For a Pending Pod, first check whether a node has already been assigned. An unscheduled Pod can have a placement problem. A Pod with a node assigned may still be waiting on an image or a volume. For high latency or OOM termination, compare observed CPU and memory with the configured requests and limits and look for evidence of throttling or a memory kill; avoid raising limits blindly, which can shift pressure to the node or increase cost.

In a scratch namespace on your disposable local cluster, create a test Pod whose CPU request exceeds the allocatable CPU on every eligible node. Remove the example CPU limit or make it at least as large as that request so API validation can accept the manifest. If namespace policy rejects the Pod at admission, record that result. Otherwise find the `FailedScheduling` event and explain why the Pod remains Pending. Delete your test Pod, recreate it with a request that fits, and check that Kubernetes assigns it a node. Remove the named test resources when done.

Next: [security and RBAC](/kubernetes/security-and-rbac/).
