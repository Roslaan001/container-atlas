---
title: Kubernetes workloads and controllers
description: Learn Pods, Deployments, ReplicaSets, StatefulSets, DaemonSets, Jobs and CronJobs through declarative manifests.
sidebar:
  order: 2
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: beginner
  environment: conceptual
  competencies: [kubernetes.workloads]
  references:
    - title: Pods
      url: https://kubernetes.io/docs/concepts/workloads/pods/
    - title: Deployments
      url: https://kubernetes.io/docs/concepts/workloads/controllers/deployment/
    - title: ReplicaSet
      url: https://kubernetes.io/docs/concepts/workloads/controllers/replicaset/
    - title: StatefulSets
      url: https://kubernetes.io/docs/concepts/workloads/controllers/statefulset/
    - title: DaemonSet
      url: https://kubernetes.io/docs/concepts/workloads/controllers/daemonset/
    - title: Jobs
      url: https://kubernetes.io/docs/concepts/workloads/controllers/job/
    - title: CronJob
      url: https://kubernetes.io/docs/concepts/workloads/controllers/cron-jobs/
    - title: Sidecar containers
      url: https://kubernetes.io/docs/concepts/workloads/pods/sidecar-containers/
  known_limitations:
    - The example manifest and kubectl commands were reviewed against Kubernetes documentation rather than executed in a recorded local cluster run.
    - A manifest must use an API version supported by the target Kubernetes version; examples should be checked against the actual cluster.
---

For the exercise, use the disposable cluster from [architecture and local clusters](/kubernetes/architecture-and-local-clusters/). The cluster must be able to pull the public example image.

## Learning objectives

- Explain the Pod as Kubernetes' smallest deployable unit.
- Use a Deployment for a stateless replicated application and inspect its rollout.
- Select a workload controller based on process lifetime and identity needs.

## Pods and controllers

A Pod groups one or more tightly coupled containers that share a network namespace and can share volumes. A **ReplicaSet** maintains a desired Pod count by creating or deleting Pods. A **Deployment** manages ReplicaSets for rolling updates and supports rollback to an earlier Pod template. Use a Deployment to manage replicas of a stateless web application.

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
          image: docker.io/library/nginx:stable-alpine
          ports:
            - name: http
              containerPort: 80
```

Save this example as `web.yaml`. The Deployment selector must match the labels in the Pod template. The image tag can change over time. To reproduce a specific release, use a digest for the intended image.

A **namespace** scopes resource names and can have its own permissions and quotas, though namespaces are not a complete security isolation boundary by themselves. Choose an unused namespace on your disposable cluster. Replace `kind-atlas-local` with your confirmed local context before running the commands.

```sh
LOCAL_CONTEXT=kind-atlas-local
WORKLOAD_NAMESPACE=atlas-workloads
kubectl --context "$LOCAL_CONTEXT" create namespace "$WORKLOAD_NAMESPACE"
kubectl --context "$LOCAL_CONTEXT" -n "$WORKLOAD_NAMESPACE" apply -f web.yaml
kubectl --context "$LOCAL_CONTEXT" -n "$WORKLOAD_NAMESPACE" rollout status deployment/web --timeout=2m
kubectl --context "$LOCAL_CONTEXT" -n "$WORKLOAD_NAMESPACE" get replicasets,pods -l app=web
```

The Deployment should reach two ready replicas. The label filter selects the ReplicaSet and Pods. Use `get deployment web` to compare their state with the Deployment's replica counts.

## Other workload types

- **StatefulSet** gives each replica a stable identity and supports persistent storage per replica. Its default Pod management policy starts and deletes Pods in order. Replication and backups are application responsibilities.
- **DaemonSet** runs a Pod on each eligible node. Use it for node agents such as log collectors.
- **Job** creates Pods to run a task to successful completion, with retries subject to its policy.
- **CronJob** creates Jobs on a schedule. A scheduled run can be missed or duplicated, so make the work safe to retry.
- A regular **init container** completes before application containers start. A Kubernetes-native **sidecar** is a restartable entry in `initContainers` that can keep running alongside application containers.

## Troubleshooting and security

If a rollout stalls, inspect Deployment conditions and ReplicaSet and Pod events. For a Pod that started and exited, check the failed container's logs. Image pull, scheduling and readiness failures have different evidence.

Containers in a Pod can reach one another over `localhost`. Use a Pod for cooperating containers and check which volumes they share. When preparing a workload for production, check its user and capability requirements.

After confirming two ready replicas, try a copy of the manifest with the image set to `example.invalid/atlas/nginx:missing`. Inspect the events for a new Pod and record why the rollout stalled. Reapply the original `web.yaml` and wait for two ready replicas. Remove the Deployment and the namespace you created, or keep them for the networking lesson.

Next: [networking and DNS](/kubernetes/networking-and-dns/).
