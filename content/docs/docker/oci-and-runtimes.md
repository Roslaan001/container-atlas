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
    - title: OCI Distribution Specification
      url: https://github.com/opencontainers/distribution-spec
    - title: Docker Engine runtime integration
      url: https://docs.docker.com/engine/daemon/alternative-runtimes/
    - title: containerd documentation
      url: https://containerd.io/docs/
    - title: containerd Runtime V2
      url: https://containerd.io/docs/main/runtime-v2/
    - title: CRI-O documentation
      url: https://cri-o.io/
    - title: Kubernetes container runtimes
      url: https://kubernetes.io/docs/setup/production-environment/container-runtimes/
    - title: Kubernetes node debugging with crictl
      url: https://kubernetes.io/docs/tasks/debug/debug-cluster/crictl/
  known_limitations:
    - Runtime components and Kubernetes support policies evolve; verify current upstream and distribution compatibility for a target cluster version.
---

## Learning objectives

- Name the OCI image, runtime and distribution specifications.
- Explain why a container image can run under more than one compatible runtime.
- Describe the broad relationship between Kubernetes, CRI and a runtime.

## Standards and implementations

The Open Container Initiative publishes specifications that support interoperability. The **image specification** describes image configuration, filesystem layers and manifests. The **runtime specification** defines the container lifecycle and the runtime bundle. The bundle includes `config.json` and makes the container root filesystem available to the runtime. The **distribution specification** defines a registry API for transferring artifacts such as images.

Docker Engine exposes an API for managing images, containers, networks and volumes. On Linux it uses **containerd** to manage the container lifecycle. **CRI-O** implements the Container Runtime Interface for Kubernetes and starts processes through a configured OCI runtime. The Docker API, Kubernetes CRI and OCI Runtime Specification serve different callers.

On a Kubernetes node, the kubelet uses CRI to ask the node runtime to pull images, prepare pod sandboxes and manage containers. The CRI implementation coordinates these operations. For an OCI-based setup, the lower-level OCI runtime configures and starts the container process.

### Where `runc` fits

In a common containerd Runtime V2 setup, the kubelet sends pod and container requests over CRI to containerd's CRI plugin. containerd manages image and container lifecycle, then invokes a runtime shim such as `containerd-shim-runc-v2`. The shim accepts lifecycle requests from containerd and invokes **`runc`**, an OCI runtime implementation, to create and start the container from a runtime bundle. The shim can keep supervising the container after the `runc` invocation exits. The OCI Runtime Specification defines the configuration and lifecycle interface; `runc` is one implementation of it.

Distributions can select another shim or OCI runtime, and managed Kubernetes services can restrict access to node-level details. When you have access to the node, verify the configured runtime and handler there.

## Practical inspection and troubleshooting

On Linux, use `docker info` on an approved Docker context to look up the Engine's default and registered runtimes. For a Kubernetes node, use the distribution's supported tools. If you have access and an explicitly configured CRI socket, `crictl info` and `crictl ps -a` can help inspect runtime information and containers.

If an image behaves differently across runtimes, compare architecture, image manifest, environment, mounts, security settings and runtime version before blaming OCI compatibility. Keep Kubernetes versions and runtime versions within the upstream/distribution support window.

When you inspect a Linux node, distinguish the CRI endpoint and runtime configuration from the low-level OCI runtime. A `containerd` process, a `containerd-shim-*` process and a `runc` invocation belong to different parts of the lifecycle; the exact processes visible depend on runtime version and how long the operation has been running.

## Security and exercise

An OCI-compatible image can still contain unsafe software or secrets. For practice, draw the path from a registry image manifest to a pod process in a containerd-based cluster. Show where image data is unpacked, where the kubelet calls CRI, where the shim receives instructions and where `runc` starts the process. Then trace the equivalent request from the Docker CLI through Docker Engine.

Continue to [Kubernetes fundamentals](/kubernetes/) or [ECR](/ecr/).
