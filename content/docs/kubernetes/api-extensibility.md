---
title: Extend the Kubernetes API safely
description: Understand custom resources, controllers and operators, API aggregation, and admission controls before operating Kubernetes extensions.
sidebar:
  order: 9
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: intermediate
  environment: conceptual
  competencies: [kubernetes.api.extensibility]
  references:
    - title: Custom resources
      url: https://kubernetes.io/docs/concepts/extend-kubernetes/api-extension/custom-resources/
    - title: CustomResourceDefinition task
      url: https://kubernetes.io/docs/tasks/extend-kubernetes/custom-resources/custom-resource-definitions/
    - title: Operator pattern
      url: https://kubernetes.io/docs/concepts/extend-kubernetes/operator/
    - title: Admission controllers
      url: https://kubernetes.io/docs/reference/access-authn-authz/admission-controllers/
    - title: Dynamic admission control
      url: https://kubernetes.io/docs/reference/access-authn-authz/extensible-admission-controllers/
  known_limitations:
    - This lesson describes upstream Kubernetes API extension concepts. Managed distributions can own or restrict extension installation and lifecycle; confirm provider-specific support and version compatibility before changing a cluster.
    - The inspection commands are examples, not a claim that they were run against a live cluster.
---

## Learning objectives

- Distinguish a custom resource definition (CRD), a custom resource (CR), a controller or operator, an aggregated API server, and an admission webhook.
- Inspect the schema, scope and version configuration of an installed CRD before relying on its API.
- Identify the lifecycle, access-control and availability risks of extensions.

Prerequisites: [Kubernetes architecture](/kubernetes/architecture-and-local-clusters/), [scheduling and reconciliation](/kubernetes/control-plane-scheduling-and-reconciliation/), and [security and RBAC](/kubernetes/security-and-rbac/).

## Choose the extension boundary

The Kubernetes API already has built-in resource types such as Pods and Deployments. A CRD adds a resource type to that API. A custom resource is an instance of that type. A CRD can describe and validate the resource's shape, but it does not itself make a workload, provision infrastructure, or reconcile desired state. A controller watches resources and takes actions; an operator is a controller pattern that encodes operational knowledge for an application or service.

Use a CRD when a resource fits Kubernetes API conventions and can be represented with a declarative schema. Use API aggregation when the extension needs a separately implemented API server or behavior that does not fit the CRD model; it adds a separately operated API server and availability boundary. Neither mechanism is a shortcut for storing arbitrary application records in the cluster API.

```text
client request
   │
   ▼
API server ── authentication ── authorization ── admission ── persistence
                                                           │
                                                           ▼
                                                  controller watches state
                                                           │
                                                           ▼
                                                reconciles external/cluster state
```

The API server accepts a custom resource according to its registered schema and policies. A controller observes the persisted object and reconciles actual state toward the desired state. This is asynchronous: an accepted `kubectl apply` does not establish that the controller is running or that reconciliation succeeded. Inspect resource status, events, controller health and its logs where available.

## Inspect an installed CRD

Before applying a custom resource, confirm the cluster context and discover the API. These commands are read-only:

```sh
kubectl config current-context
kubectl api-resources --api-group=karpenter.sh
kubectl get crd nodepools.karpenter.sh -o yaml
kubectl get nodepool general-purpose -o yaml
```

The example resource is EKS Auto Mode's Karpenter API and will not exist in every Kubernetes cluster. On another cluster, substitute a CRD that is already installed; do not install one simply to make these commands succeed. Read the CRD's group, scope, `spec.versions` entries (`served` and `storage`), schema and status conditions. Read the custom resource's status and owner/reference fields if present. Exact fields are extension-specific.

CRD schemas are part of the API contract. Review validation and defaulting behavior, version transitions, conversion configuration, and which version is stored before changing a schema. A served version can differ from the storage version. Clients and controllers must remain compatible during a migration. CRD deletion is particularly consequential: it removes the custom API endpoint and deletes the custom resources of that type. Back up required custom-resource state and plan dependent controller and infrastructure cleanup before removing an extension.

The API object and its reconciler have different access needs. A user's or workload's permission to read or change a custom resource is granted through RBAC for that API group and resource. The controller also needs only the permissions required to watch and reconcile its resources. Review both permission surfaces; installing a CRD does not grant access, and a broad ClusterRole can expose cluster-wide control.

## Admission is on the request path

Admission runs after authentication and authorization, before an accepted write is persisted. Mutating admission can change an object; validating admission can accept or reject it. Built-in admission plugins and dynamically configured webhooks are distinct mechanisms. Admission is not a background controller and does not continuously reconcile an object after it is stored.

Webhooks add a synchronous dependency to API writes. Review their timeout and failure policy, availability across upgrades, certificate and network setup, and which requests they intercept. A fail-closed policy can block matching writes while the webhook is unavailable; fail-open behavior can let a write through without the intended check. Scope rules narrowly and test bootstrap and recovery behavior. Admission should not be treated as a substitute for authorization or as a guarantee that every workload remains compliant after admission.

## Exercise: trace an extension without changing it

On a disposable cluster where the EKS Auto Mode NodePool API is already installed, use the read-only commands above. Record the API group, scope, served and storage versions, one schema constraint, and the current NodePool status. Then explain:

1. Which parts come from the CRD and which behavior belongs to the AWS-managed controller?
2. Which RBAC rules allow your identity to read or change NodePools?
3. What could happen to NodePool objects if the CRD were deleted?
4. Where would an admission webhook act in a NodePool update, and what would a fail-closed webhook outage affect?

Do not edit or delete the managed NodePool or CRD. If Auto Mode is unavailable, use a written CRD definition and identify which observations cannot be confirmed in your environment. Keep the evidence and explanation; this conceptual inspection alone does not independently demonstrate production operation.

For structured EKS practice, see [Kubernetes competencies on EKS Auto Mode](/eks/kubernetes-competency-practice/). It now includes a read-only API-extension inspection; its AWS run history does not yet include that added step.

## Further reading

- [Trace Kubernetes scheduling and reconciliation](/kubernetes/control-plane-scheduling-and-reconciliation/)
- [Kubernetes security and RBAC](/kubernetes/security-and-rbac/)
- [EKS Auto Mode NodePools and NodeClasses](/eks/auto-mode-nodepools/)
