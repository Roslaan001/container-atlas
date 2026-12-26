---
title: Kubernetes configuration and storage
description: Configure Pods with ConfigMaps and Secrets and follow persistent storage through PVCs and StorageClasses.
sidebar:
  order: 4
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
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
    - title: Volumes
      url: https://kubernetes.io/docs/concepts/storage/volumes/
    - title: CSI drivers
      url: https://kubernetes-csi.github.io/docs/
  known_limitations:
    - The example PVC manifest and kubectl steps were reviewed against Kubernetes documentation rather than executed in a recorded local cluster run.
    - Secret encryption at rest, default StorageClass settings and supported volume access modes depend on the cluster.
---

You should know how Pods use container filesystems and how to identify the context and namespace of your disposable local cluster.

## Learning objectives

- Separate deploy-specific configuration from container images.
- Explain the security limits and lifecycle of a Kubernetes Secret.
- Trace a PersistentVolumeClaim to a volume provisioner and mounted filesystem.

## Configuration

A **ConfigMap** stores non-confidential key/value configuration. A **Secret** holds sensitive values, and its base64-encoded `data` field can be decoded by anyone who can read it. Limit API access and permission to create Pods in namespaces that contain sensitive Secrets, because a user who can create a Pod may be able to mount those Secrets. Check whether the cluster has configured encryption at rest for Secrets. Use your approved secret workflow for real credentials and keep them out of source control and shell history.

ConfigMap and Secret values supplied as environment variables are set when the container starts. Restart the container, for example through a Deployment rollout, to pick up a change. When the same data is mounted as a volume, Kubernetes updates the projected files after a delay, and the application must reread them. Mounts using `subPath` keep the original contents for that container.

## Persistent data

A container's writable layer is tied to that container instance. For data that must outlive the Pod (not just a single container restart), a Pod can mount storage through a namespaced **PersistentVolumeClaim (PVC)**. The claim requests capacity and an access mode. It binds to a **PersistentVolume (PV)**, a cluster-scoped record for the backing storage. A relevant **StorageClass** identifies the dynamic provisioner and its settings when new storage must be created. Many provisioners use the Container Storage Interface (CSI). A claim can also bind to a suitable pre-existing PV.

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

This example requests 1 GiB with `ReadWriteOnce`, meaning the volume can be mounted read-write by one node at a time. Multiple Pods on that node can still use it. Since the manifest omits `storageClassName`, Kubernetes uses the default class if one exists. Binding depends on a matching PV or working dynamic provisioner. A class configured to `WaitForFirstConsumer` can leave the claim Pending until a Pod uses it so that provisioning can account for where that Pod can run.

## Troubleshooting, cost and exercise

If a PVC is Pending, check the claim's events, the StorageClass and binding mode, requested capacity and access mode, and any topology constraints. If a Pod cannot mount a bound claim, check its events for attach or mount errors. Before deleting a claim, inspect the bound PV's reclaim policy. `Delete` can remove the backing storage if the driver supports it. `Retain` leaves the backing volume intact for an administrator to reclaim, which can leave orphaned cloud volumes incurring storage charges until removed. Back up any needed data before deleting a claim.

On your disposable local cluster, use `kubectl --context CONTEXT get storageclass` with the local context name and record the default class, provisioner, binding mode and reclaim policy. If the default uses disposable local storage and you know how it is reclaimed, apply the example claim in a scratch namespace. Describe it and record either the bound PV and backing storage type or the event explaining why it is Pending. Delete the test claim and check whether the PV was removed or retained according to its policy.

Next: [resources and scheduling](/kubernetes/resources-and-scheduling/).
