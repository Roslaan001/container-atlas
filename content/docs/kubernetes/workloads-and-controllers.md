---
title: Kubernetes workloads and controllers
description: Learn Pods, Deployments, ReplicaSets, StatefulSets, DaemonSets, Jobs and CronJobs through declarative manifests.
sidebar:
  order: 2
atlas:
  type: lesson
  status: draft
  last_reviewed: 2026-12-07
  level: beginner
  environment: conceptual
  competencies: [kubernetes.workloads]
  references:
    - title: Pods
      url: https://kubernetes.io/docs/concepts/workloads/pods/
    - title: Deployments
      url: https://kubernetes.io/docs/concepts/workloads/controllers/deployment/
    - title: StatefulSets
      url: https://kubernetes.io/docs/concepts/workloads/controllers/statefulset/
    - title: DaemonSet
      url: https://kubernetes.io/docs/concepts/workloads/controllers/daemonset/
    - title: Jobs and CronJobs
      url: https://kubernetes.io/docs/concepts/workloads/controllers/job/
  known_limitations:
    - A manifest must use an API version supported by the target Kubernetes version; examples should be checked against the actual cluster.
---

## Learning objectives

- Explain the Pod as Kubernetes' smallest deployable unit.
- Use a Deployment for a stateless replicated application and inspect its rollout.
- Select a workload controller based on process lifetime and identity needs.

## Pods and controllers

A Pod groups one or more tightly coupled containers that share network identity and can share volumes. Pods are replaceable; direct Pod creation does not provide durable replica management. A **ReplicaSet** maintains a desired Pod count, and a **Deployment** manages ReplicaSets to support declarative updates and rollback. Usually create Deployments rather than managing ReplicaSets directly.

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
spec:
  replicas: 2
  selector:
    matchLabels: { app: web }
  template:
    metadata:
      labels: { app: web }
    spec:
      containers:
        - name: web
          image: nginx:1.27
          ports:
            - name: http
              containerPort: 80
```

This is an illustrative manifest, not tested against a particular cluster or current image digest. The selector must match Pod-template labels. Pin and update images according to a release policy rather than treating the example tag as a production recommendation.

`kubectl apply -f web.yaml` declares the desired state; `kubectl rollout status deployment/web` waits for rollout conditions; `kubectl get pods -l app=web` inspects selected Pods. Before running commands, verify the context is a disposable local cluster.

Most workload objects live in a **namespace**, which groups names and supports scoped policy and quotas. Namespaces are useful organization and access-control boundaries, but are not a complete isolation boundary by themselves. Always include the intended namespace in commands that could modify state.

## Other workload types

- **StatefulSet:** stable identity and ordered behavior often needed by stateful applications; it does not itself provide a backup or database guarantee.
- **DaemonSet:** typically schedules a Pod onto eligible nodes, for node agents such as logging or networking components.
- **Job:** runs a task to completion with retry behavior.
- **CronJob:** creates Jobs on a schedule; time zones, missed schedules and duplicate execution behavior require careful design.
- **Init container:** completes setup before application containers start. **Sidecar:** a supporting container in the same Pod, with lifecycle semantics that can depend on Kubernetes version and configuration.

## Troubleshooting and security

If a rollout stalls, inspect Deployment conditions, ReplicaSet events and Pod events/logs. Image pull, scheduling, readiness and crash failures have different evidence. Avoid setting replicas to zero as a first response without understanding traffic and controller behavior.

Use non-root users and minimal capabilities where supported. A Pod is a shared trust boundary for its containers: containers in one Pod share a network namespace and should be designed to trust one another appropriately.

Exercise: apply a Deployment to a local cluster, verify two replicas, change the image to an intentionally invalid image in a disposable namespace, inspect events, then restore the manifest and verify recovery. Clean up only the named workload/namespace.

Next: [networking and DNS](/kubernetes/networking-and-dns/).
