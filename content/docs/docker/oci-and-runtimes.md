---
title: OCI specifications and container runtimes
description: Understand image, runtime and distribution specifications and how Docker Engine, containerd and CRI-O fit together.
sidebar:
  order: 7
atlas:
  type: lesson
  status: draft
  last_reviewed: 2026-12-07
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

## Practical inspection and troubleshooting

On Linux, `docker info` may report runtime configuration for Docker Engine. Kubernetes nodes are inspected with their distribution's supported tools and configuration; do not assume a Docker daemon exists on every node. `crictl` can inspect CRI-managed state when correctly configured and authorized.

If an image behaves differently across runtimes, compare architecture, image manifest, environment, mounts, security settings and runtime version before blaming OCI compatibility. Keep Kubernetes versions and runtime versions within the upstream/distribution support window.

## Security and exercise

An OCI-compatible image can still contain unsafe software or secrets. Specifications enable format compatibility; they do not certify security. Exercise: draw the path from a registry image manifest to a pod process, labeling registry, kubelet, CRI, containerd/CRI-O and OCI runtime responsibilities. Then compare that with the Docker CLI → Engine path.

Continue to [Kubernetes fundamentals](/kubernetes/) or [ECR](/ecr/).
