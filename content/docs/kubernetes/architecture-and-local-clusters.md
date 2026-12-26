---
title: Kubernetes architecture and local clusters
description: Understand the Kubernetes control plane and nodes, then inspect an isolated kind or Minikube context.
sidebar:
  order: 1
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: beginner
  environment: conceptual
  competencies: [kubernetes.architecture.local]
  references:
    - title: Kubernetes components
      url: https://kubernetes.io/docs/concepts/overview/components/
    - title: Kubernetes API concepts
      url: https://kubernetes.io/docs/reference/using-api/api-concepts/
    - title: Configure access to multiple clusters
      url: https://kubernetes.io/docs/tasks/access-application-cluster/configure-access-multiple-clusters/
    - title: Kubernetes version skew policy
      url: https://kubernetes.io/releases/version-skew-policy/#kubectl
    - title: kind quick start
      url: https://kind.sigs.k8s.io/docs/user/quick-start/
    - title: Minikube documentation
      url: https://minikube.sigs.k8s.io/docs/start/
  known_limitations:
    - Commands and guidance were reviewed against Kubernetes documentation rather than executed in a recorded local cluster run.
    - Local networking and storage depend on the kind or Minikube configuration and driver and do not reproduce all managed or production cluster (such as EKS) behavior.
---

You should be comfortable running a container and using the terminal. For the exercise, install `kubectl` and a supported local cluster tool and driver. Choose a `kubectl` version within one minor release of the cluster's API server.

## Learning objectives

- Name key control-plane and worker-node components and their roles.
- Explain desired state and reconciliation through the Kubernetes API.
- Check the active kubectl context before creating local resources.

## Cluster components

The **API server** exposes the Kubernetes API and validates requests. **etcd** stores cluster state. The **scheduler** selects a suitable node for an unscheduled Pod when one is available. The **controller manager** runs controllers that compare observed and desired state and act on differences. These components form the control plane; managed services such as Amazon EKS operate them for you, while their conceptual roles remain.

On each node, the **kubelet** works with a runtime through the Container Runtime Interface (CRI) to run assigned Pods. **kube-proxy** implements part of the Service networking model on many clusters. Some network implementations provide Service forwarding themselves.

When you apply a Deployment, `kubectl` submits its configuration to the API server. The Deployment controller manages ReplicaSets, a ReplicaSet controller creates Pods to reach the desired count, the scheduler assigns those Pods to nodes, and each node's kubelet starts their containers. This happens asynchronously after the API accepts the configuration.

## Local cluster safety

kind runs Kubernetes nodes as containers. Minikube supports container and virtual machine drivers. Create a disposable cluster using the [kind quick start](https://kind.sigs.k8s.io/docs/user/quick-start/) or [Minikube setup guide](https://minikube.sigs.k8s.io/docs/start/), using a name distinct from your other clusters.

A kubeconfig context combines a cluster, a user and an optional default namespace. Inspect the selected context and confirm it is the one you just created before contacting the API server.

```sh
kubectl config current-context
kubectl config get-contexts
```

In the next block, replace `kind-atlas-local` with your confirmed local context. Use the same context explicitly for later commands and supply the intended namespace when working with namespaced resources.

```sh
LOCAL_CONTEXT=kind-atlas-local
kubectl --context "$LOCAL_CONTEXT" cluster-info
kubectl --context "$LOCAL_CONTEXT" get nodes
```

Keep your kubeconfig private because it can contain credentials or references to them.

## Troubleshooting and exercise

If `kubectl` cannot connect, confirm the context, API endpoint and credentials. If the API responds but a node shows `NotReady`, use `kubectl --context "$LOCAL_CONTEXT" describe node NODE` with the observed node name to inspect its conditions and events.

Record the local context, the number of nodes and which nodes report `Ready`. Explain what `kubectl config current-context` can tell you before the cluster is reachable and what needs a successful API request. Keep the cluster for the next exercises, then use `kind delete cluster --name NAME` or `minikube delete -p NAME` with the exact name you created.

Next: [workloads and controllers](/kubernetes/workloads-and-controllers/).
