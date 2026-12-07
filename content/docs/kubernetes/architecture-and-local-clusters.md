---
title: Kubernetes architecture and local clusters
description: Understand the Kubernetes control plane and nodes, then inspect an isolated Kind or Minikube context.
sidebar:
  order: 1
atlas:
  type: lesson
  status: draft
  last_reviewed: 2026-12-07
  level: beginner
  environment: conceptual
  competencies: [kubernetes.architecture.local]
  references:
    - title: Kubernetes components
      url: https://kubernetes.io/docs/concepts/overview/components/
    - title: Kubernetes API concepts
      url: https://kubernetes.io/docs/reference/using-api/
    - title: Kind documentation
      url: https://kind.sigs.k8s.io/docs/user/quick-start/
    - title: Minikube documentation
      url: https://minikube.sigs.k8s.io/docs/start/
  known_limitations:
    - Local cluster networking and storage differ from managed or production clusters; neither Kind nor Minikube reproduces all EKS behavior.
---

## Learning objectives

- Name key control-plane and worker-node components and their roles.
- Explain desired state and reconciliation through the Kubernetes API.
- Check the active kubectl context before creating local resources.

## Cluster components

The **API server** exposes the Kubernetes API and validates requests. **etcd** stores cluster state used by the control plane. The **scheduler** selects a suitable node for unscheduled pods. The **controller manager** runs controllers that compare observed and desired state and take action. These components form the control plane; managed services may operate them for you, but their conceptual roles remain.

On each node, the **kubelet** talks to the control plane and ensures assigned pods are running. It uses a CRI-compatible container runtime. **kube-proxy** or an alternative dataplane implements Service-related networking behavior, depending on cluster networking design. These are not application containers and should not be confused with the API objects learners create.

Kubernetes objects are declarative API records. A Deployment asks the system to maintain a desired number of replicas; controllers reconcile current state toward that target. `kubectl apply` submits configuration to the API; it does not directly start a process on a particular machine.

## Local cluster safety

Kind runs Kubernetes nodes as containers; Minikube supports several local drivers. Both can help learn core APIs without AWS. Installation, resource use and cleanup differ by version and driver. Before any apply or delete, confirm context and namespace:

```sh
kubectl config current-context
kubectl cluster-info
kubectl get nodes -o wide
kubectl config view --minify
```

Do not print or share full kubeconfig files: they may contain sensitive credentials. A context points kubectl at a cluster and can persist beyond a terminal session; a wrong context can make a correct command harmful.

## Troubleshooting and exercise

If `kubectl` cannot connect, verify context, endpoint reachability and credentials before editing cluster configuration. A `NotReady` node can reflect kubelet, runtime or network issues; inspect node conditions and events rather than guessing.

Exercise: start a disposable local Kind or Minikube cluster using current upstream instructions. Verify current context and nodes, then delete only that local cluster by its explicit name. This lesson does not claim the cluster was created during authoring.

Next: [workloads and controllers](/kubernetes/workloads-and-controllers/).
