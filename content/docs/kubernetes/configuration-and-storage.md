---
title: Kubernetes configuration and storage
description: Configure Pods with ConfigMaps and Secrets and follow persistent storage through PVCs and StorageClasses.
sidebar:
  order: 4
atlas:
  type: lesson
  status: draft
  last_reviewed: 2026-12-07
  level: beginner
  environment: conceptual
  competencies: [kubernetes.configuration.storage]
  references:
    - title: ConfigMaps
      url: https://kubernetes.io/docs/concepts/configuration/configmap/
    - title: Secrets
      url: https://kubernetes.io/docs/concepts/configuration/secret/
    - title: Persistent Volumes
      url: https://kubernetes.io/docs/concepts/storage/persistent-volumes/
    - title: Storage Classes
      url: https://kubernetes.io/docs/concepts/storage/storage-classes/
    - title: CSI drivers
      url: https://kubernetes-csi.github.io/docs/
  known_limitations:
    - Secret encryption at rest and storage behavior depend on cluster configuration; Kubernetes Secret objects are not automatically encrypted merely because their data is base64 encoded.
---

## Learning objectives

- Separate deploy-specific configuration from container images.
- Explain the security limits and lifecycle of a Kubernetes Secret.
- Trace a PersistentVolumeClaim to a volume provisioner and mounted filesystem.

## Configuration

A **ConfigMap** stores non-confidential key/value configuration. A **Secret** is intended for sensitive values, but its API representation is not a complete secret-management system. Base64 encoding is reversible, RBAC controls access, and encryption at rest must be configured where required. Avoid putting real credentials in manifests, source control or command-line arguments; use an approved external secret workflow when available.

Environment variables sourced from ConfigMaps/Secrets are set when a container starts; changing the source does not necessarily update already-running process environments. Mounted projected data can update according to Kubernetes behavior, but the application must reload it. Verify the documented semantics for the consumption method.

## Persistent data

A container writable layer disappears with the container. A **PersistentVolume (PV)** represents storage available to the cluster. A **PersistentVolumeClaim (PVC)** requests storage. A **StorageClass** describes a class of dynamic provisioning, usually through a CSI driver. Access modes and topology constrain where/how storage can be attached; they do not guarantee application-level replication or backup.

```yaml
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: app-data
spec:
  accessModes: [ReadWriteOnce]
  resources:
    requests:
      storage: 1Gi
```

This illustrative claim omits a StorageClass and depends on a cluster default provisioner. It is not portable evidence that a volume will be provisioned. A local cluster, EKS and other environments may use different drivers and reclaim behavior.

## Troubleshooting, cost and exercise

If a PVC is Pending, inspect its events, StorageClass, requested access mode, capacity, topology and CSI controller/node components. If a Pod cannot mount, inspect Pod events and the driver. Deleting a PVC can affect data according to PV reclaim policy and storage platform behavior; back up before cleanup.

Exercise: draw a PVC → PV → CSI provisioner → storage device relationship for a local cluster. Check the default StorageClass and create a disposable claim only if you know its cleanup/reclaim behavior. Never store real secrets in the exercise.

Next: [resources and scheduling](/kubernetes/resources-and-scheduling/).
