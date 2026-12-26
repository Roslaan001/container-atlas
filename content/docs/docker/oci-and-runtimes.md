---
title: OCI specifications and container runtimes
description: Understand image, runtime and distribution specifications and how Docker Engine, containerd and CRI-O fit together.
sidebar:
  order: 7
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: intermediate
  environment: conceptual
  competencies: [docker.oci.runtimes]
  references:
    - title: Open Container Initiative
      url: https://opencontainers.org/
    - title: OCI Image Specification
      url: https://github.com/opencontainers/image-spec
    - title: OCI Runtime Specification
      url: https://github.com/opencontainers/runtime-spec
    - title: containerd documentation
      url: https://containerd.io/docs/
    - title: containerd Runtime V2
      url: https://containerd.io/docs/main/runtime-v2/
    - title: CRI-O documentation
      url: https://cri-o.io/
    - title: Kubernetes container runtimes
      url: https://kubernetes.io/docs/setup/production-environment/container-runtimes/
  known_limitations:
    - Runtime components and Kubernetes support policies evolve; verify current upstream and distribution compatibility for a target cluster version.
---

## Learning objectives

- Name the OCI image, runtime and distribution specifications.
- Explain why a container image can run under more than one compatible runtime.
- Describe the broad relationship between Kubernetes, CRI and a runtime.

## Standards and implementations

The Open Container Initiative publishes specifications that support interoperability. The **image specification** describes image configuration, filesystem layers and manifests. The **runtime specification** describes how to configure and run a container process in a bundle. The **distribution specification** describes pushing and pulling artifacts through a registry protocol.

Docker Engine is a product that exposes an API and manages images, containers, networking and volumes. It can use lower-level runtime components. **containerd** is a container lifecycle manager used by several platforms. **CRI-O** is a Kubernetes-focused runtime implementation. They are not all equivalent layers: a CLI/engine, a CRI implementation and an OCI runtime have distinct responsibilities.

Kubernetes speaks the Container Runtime Interface (CRI) to a compatible node runtime. The runtime pulls images and starts containers according to Kubernetes requests. The kubelet manages pod lifecycle on the node; the OCI runtime handles lower-level process/container setup. Exact implementation details vary by distribution and version.

### Where `runc` fits

In a common containerd Runtime V2 setup, the kubelet sends pod and container requests over CRI to containerd's CRI plugin. containerd manages image and container lifecycle, then invokes a runtime shim such as `containerd-shim-runc-v2`. The shim keeps the container task connected to containerd; the shim uses **`runc`**, an OCI runtime implementation, to create and start the container process from an OCI runtime bundle. The OCI Runtime Specification defines the configuration and lifecycle interface; `runc` is one implementation of it.

This is a useful model for reading a process tree or runtime configuration, not a guarantee about every node. A distribution can select another shim or OCI runtime, and managed Kubernetes services can hide or restrict node-level details. Verify the runtime and its configured handler on the actual node instead of assuming that every Kubernetes container is started by `runc`.

## Practical inspection and troubleshooting

On Linux, `docker info` may report runtime configuration for Docker Engine. Kubernetes nodes are inspected with their distribution's supported tools and configuration; do not assume a Docker daemon exists on every node. `crictl` can inspect CRI-managed state when correctly configured and authorized.

If an image behaves differently across runtimes, compare architecture, image manifest, environment, mounts, security settings and runtime version before blaming OCI compatibility. Keep Kubernetes versions and runtime versions within the upstream/distribution support window.

When you inspect a Linux node, distinguish the CRI endpoint and runtime configuration from the low-level OCI runtime. A `containerd` process, a `containerd-shim-*` process and a `runc` invocation belong to different parts of the lifecycle; the exact processes visible depend on runtime version and how long the operation has been running.

## Security and exercise

An OCI-compatible image can still contain unsafe software or secrets. Specifications enable format compatibility; they do not certify security. Exercise: draw the path from a registry image manifest to a pod process, labeling registry, kubelet, CRI, containerd/CRI-O, the shim and OCI runtime responsibilities. Mark `runc` as an implementation, not as part of the specification. Then compare that with the Docker CLI → Engine path.

Continue to [Kubernetes fundamentals](/kubernetes/) or [ECR](/ecr/).
