---
title: Trace Kubernetes scheduling and reconciliation
description: Follow a declarative workload through API storage, workload controllers, scheduler placement, and kubelet execution to diagnose where progress stops.
sidebar:
  order: 8
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: intermediate
  environment: conceptual
  competencies: [kubernetes.architecture.control-loops]
  references:
    - title: Kubernetes components
      url: https://kubernetes.io/docs/concepts/overview/components/
    - title: Controllers
      url: https://kubernetes.io/docs/concepts/architecture/controller/
    - title: Kubernetes Scheduler
      url: https://kubernetes.io/docs/concepts/scheduling-eviction/kube-scheduler/
    - title: Scheduling Framework
      url: https://kubernetes.io/docs/concepts/scheduling-eviction/scheduling-framework/
    - title: Kubernetes API concepts
      url: https://kubernetes.io/docs/reference/using-api/api-concepts/
  known_limitations:
    - This lesson describes upstream Kubernetes control flow at a conceptual level; it does not inspect a live control plane or verify a specific distribution's implementation.
    - Managed services such as EKS do not expose every control-plane process or internal metric to cluster users, and event text and timing vary by version and provider.
---

## Learning objectives

- Trace a Deployment from an API request to running containers without treating `kubectl apply` as a direct start command.
- Explain how controllers use reconciliation and how the scheduler chooses and binds a node.
- Distinguish scheduling from node provisioning and container execution.
- Use ownership, status, events and node assignment to locate a stalled transition.

Prerequisites: [Kubernetes architecture](/kubernetes/architecture-and-local-clusters/), [workloads and controllers](/kubernetes/workloads-and-controllers/), and [resources and scheduling](/kubernetes/resources-and-scheduling/).

## The control flow

Kubernetes is a set of cooperating API clients and control loops. A manifest declares desired state. The API server authenticates and authorizes the request, applies admission and validation, and persists accepted objects through its storage layer (etcd in a standard upstream control plane). Controllers and other clients observe API state and make further API changes. On a worker, the kubelet acts on Pods assigned to that node.

```text
kubectl apply Deployment
  → API server validates and stores accepted object
  → Deployment controller creates or updates a ReplicaSet
  → ReplicaSet controller creates Pods
  → scheduler selects and binds each Pod to a node
  → kubelet on that node asks the CRI runtime to start containers
  → kubelet reports observed status through the API
```

The arrows show a common Deployment path, not a single synchronous transaction. Other controllers, admission webhooks, storage and networking components can participate. A successful `kubectl apply` means the API server accepted the submitted change; it does not mean a Pod has been scheduled, started, or made ready.

## Controllers reconcile current state

A controller watches relevant API objects, reads the current state, compares it with the desired state, and makes changes intended to close the gap. A Deployment controller manages ReplicaSets; a ReplicaSet controller manages matching Pods. A controller can run the same reconciliation more than once, and other actors can change objects between reconciliations. The controller therefore works from observed state instead of assuming a previous action completed exactly once.

Watch events tell clients that state may need attention; they are not a durable instruction to perform one particular action. Controllers should re-read the latest object state, handle missing or already-updated objects, and safely retry. This is why status and ownership references matter: they show which objects currently exist and which parent manages them. Progress may be asynchronous, and multiple loops can each update status over time.

For a Deployment, inspect the ownership chain rather than inferring it from similar labels:

```sh
kubectl get deployment,replicaset,pod -n NAMESPACE -o wide
kubectl describe deployment NAME -n NAMESPACE
kubectl get pod POD -n NAMESPACE -o yaml
```

In the Pod YAML, `metadata.ownerReferences` identifies its managing object. Exact names and generated suffixes vary. A ReplicaSet-owned Pod is the normal Deployment path; deleting that Pod alone usually causes the ReplicaSet controller to create a replacement.

## The scheduler chooses placement; it does not add capacity

The scheduler watches for Pods that have not been assigned a node. It evaluates candidates against hard constraints such as resource requests, node selectors, affinity, taints and volume constraints. The filter phase removes infeasible nodes. Scoring ranks the remaining feasible nodes according to active plugins and policy. If a suitable node is selected, the scheduler binds the Pod to it through the API server.

If no node is feasible, the Pod remains unscheduled and the scheduler can try again when relevant state changes. A node autoscaler is a separate component or service that may react to unschedulable Pods by requesting capacity. On EKS Auto Mode, AWS-managed capacity provisioning can participate in this broader flow; it is not the kube-scheduler creating EC2 instances. Do not infer that a Pod is blocked on node capacity until you inspect its events and the provider's node-provisioning status.

Scheduling answers **where can this Pod run?** It does not start the container. Once a Pod is assigned to a node, the kubelet on that node observes it and works with a CRI-compatible runtime to create the sandbox and containers. Image pulls, volume mounting, CNI setup, startup and readiness can still fail after placement.

## Find the boundary where progress stopped

| Evidence | Likely boundary to inspect next |
| --- | --- |
| Deployment exists but no ReplicaSet appears | Deployment controller availability, Deployment conditions, events, and control-plane access |
| ReplicaSet exists but expected Pods do not | ReplicaSet selector/template, ownership, quota/admission errors, and events |
| Pod has no `.spec.nodeName` and reports `Pending` | Scheduler events, requests, feasible nodes, affinity, taints, topology and storage constraints |
| Pod has a node assignment but no running container | Kubelet/node conditions, Pod events, image pull, volume and CNI setup, then runtime status |
| Container is running but Pod is not Ready | Readiness probe, application dependencies, and endpoint conditions |

These are investigation branches, not proof of a root cause. Events can expire, and managed control planes may hide component logs. Correlate timestamps and object status; if an expected object is absent, check admission and API errors rather than assuming a controller silently ignored it.

## Local observation exercise

Use only a disposable Kind or Minikube cluster. First verify the context and nodes as described in [Kubernetes architecture](/kubernetes/architecture-and-local-clusters/). Do not run the create or delete commands against a shared or production cluster.

Create a small workload in a dedicated namespace, then watch each object type while controllers and the scheduler act:

```sh
kubectl create namespace atlas-control-flow
kubectl create deployment web --image=nginx:stable --replicas=2 -n atlas-control-flow
kubectl get deployment,replicaset,pod -n atlas-control-flow -w
```

In a second terminal, inspect the Deployment, its ReplicaSet, Pod owner references, `.spec.nodeName`, conditions and events. Explain which actor made each observed transition. Exact rollout timing and event wording vary; do not treat an expected observation as evidence that you ran this exercise.

When finished, remove only the dedicated namespace from the verified local context:

```sh
kubectl delete namespace atlas-control-flow
```

Record your own evidence: the parent-to-child owner references, when a node name first appeared, and one status or event that identifies the component responsible for the next action. This is a learning exercise; completing it does not independently verify the competency.

## Further reading

- [Kubernetes architecture and local clusters](/kubernetes/architecture-and-local-clusters/)
- [Kubernetes resources and scheduling](/kubernetes/resources-and-scheduling/)
- [EKS Kubernetes competency practice](/eks/kubernetes-competency-practice/) — AWS resource-creating lab; review its cost, permissions and cleanup requirements before use.
