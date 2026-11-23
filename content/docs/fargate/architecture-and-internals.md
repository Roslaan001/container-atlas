---
title: Fargate architecture and Firecracker MicroVM internals
description: How AWS Fargate uses Firecracker MicroVMs for hardware virtualization, kernel-level task isolation, awsvpc networking directly in your subnet, and why host-level primitives are blocked.
sidebar:
  order: 4
  label: MicroVM architecture
atlas:
  type: lesson
  services: [Fargate, ECS, EKS]
  status: locally-tested
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-23
  level: intermediate
  environment: local
  tested_with:
    - Amazon ECS on AWS Fargate Platform Version 1.4.0
    - AWS CLI 2.41.2
  competencies:
    - fargate.architecture.microvm-isolation
  references:
    - title: Firecracker - Lightweight Virtual Machines for Serverless Computing
      url: https://firecracker-microvm.github.io/
    - title: Amazon ECS task definition differences for Fargate
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/fargate-tasks-services.html
    - title: Amazon ECS task metadata endpoint version 4
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task-metadata-endpoint-v4.html
    - title: AWS Fargate security considerations
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/security-fargate.html
---

On traditional virtual machines or bare-metal instances (such as Amazon EC2), multiple containers share a single operating system kernel. Linux namespaces and cgroups partition processes, file paths, and memory limits, but any unpatched kernel vulnerability (such as a dirty COW exploit or container escape CVE) can compromise the host and allow access to neighboring co-located containers.

**AWS Fargate removes the shared kernel model completely.** Every Amazon ECS task or Amazon EKS Pod running on Fargate executes within a dedicated, hardware-isolated **Firecracker MicroVM**.

This guide details how Fargate constructs this isolation boundary, how networking and credentials operate within the microVM, and why specific low-level container primitives are intentionally disallowed.

---

## 1. The Firecracker MicroVM boundary

AWS Fargate provisions tasks onto a fleet of AWS-managed bare-metal EC2 instances (such as `c5`, `m5`, or `i3en` instances running a minimal KVM hypervisor). However, tenant containers never run directly on the bare-metal host.

```text
+-----------------------------------------------------------------------------------------+
| AWS-Managed Physical Host (KVM Hypervisor)                                              |
|                                                                                         |
|  +---------------------------------------+   +---------------------------------------+  |
|  | MicroVM A (Customer Task 1)           |   | MicroVM B (Customer Task 2 / Tenant B)|  |
|  | +-----------------------------------+ |   | +-----------------------------------+ |  |
|  | | Dedicated Minimal Linux Kernel    | |   | | Dedicated Minimal Linux Kernel    | |  |
|  | +-----------------------------------+ |   | +-----------------------------------+ |  |
|  | | App Container | Sidecar (Envoy)   | |   | | Database / Worker Container       | |  |
|  | | (Shared Network Namespace/veth)   | |   | | (Shared Network Namespace/veth)   | |  |
|  | +-----------------------------------+ |   | +-----------------------------------+ |  |
|  |   | Dedicated Task ENI                |   |   | Dedicated Task ENI                |  |
|  +---|-----------------------------------+   +---|-----------------------------------+  |
+------|-------------------------------------------|--------------------------------------+
       |                                           |
       v (VPC Data Path)                           v (VPC Data Path)
  Subnet A (10.0.1.42)                        Subnet B (10.0.2.115)
```

### Characteristics of the MicroVM
1. **Dedicated Linux Kernel:** Each MicroVM boots an independent, stripped-down Linux kernel (~5 MB memory footprint). System calls executed by your application (`clone`, `open`, `ioctl`, `bpf`) are processed exclusively by that task's private kernel.
2. **Minimal Device Emulation:** Unlike traditional QEMU-based hypervisors that emulate legacy hardware (PCI buses, IDE controllers, sound cards), Firecracker implements only four device types:
   - `virtio-net` (network interface)
   - `virtio-block` (ephemeral disk)
   - `virtio-vsock` (in-VM communication channel for task agent)
   - Minimal serial console / RTC clock
   This drastically minimizes the hypervisor attack surface.
3. **Sub-Second Boot Overhead:** Firecracker boots a microVM in ~5 milliseconds. The majority of Fargate's ~30–60 second task startup time is consumed by VPC ENI attachment, IP allocation, and container image layer extraction—not microVM virtualization.

---

## 2. Task-level networking: `awsvpc` and Task ENIs

On Amazon EC2, containers can run in `bridge`, `host`, `macvlan`, or `awsvpc` network modes. On AWS Fargate, **`awsvpc` is the only supported network mode**.

### How Task ENIs work
1. **Direct Subnet Allocation:** When ECS places a task, Fargate allocates a dedicated Elastic Network Interface (ENI) directly from your customer VPC subnet.
2. **Dedicated Private IP:** The task receives its own private IPv4 (and optional IPv6) address inside your subnet CIDR.
3. **Dedicated Security Groups:** Security groups are applied directly to the task's ENI. Inbound and outbound firewall rules apply to that specific task, completely independent of other tasks running on the same cluster or underlying physical host.
4. **Inter-Container Communication within a Task:**
   - Multiple containers inside the same task definition share the microVM's single network namespace.
   - Container `web` and sidecar `envoy` communicate with each other over `localhost` (`127.0.0.1`) without network encapsulation or routing hops.

> [!IMPORTANT]
> Because every Fargate task consumes one private IP address from your subnet, large-scale Fargate deployments can exhaust subnet CIDR blocks quickly. For example, a service scaling from 20 to 100 tasks requires 80 free IP addresses. Always size Fargate subnets with adequate buffer (e.g., `/22` or `/20` subnets).

---

## 3. Metadata and Credential Delivery: Task Metadata v4

Because Fargate hides the underlying EC2 host, containers running on Fargate **cannot reach the EC2 Instance Metadata Service (IMDS)** at `169.254.169.254`. If your code attempts to fetch credentials or host IDs from IMDS, the request times out:

```bash
# Inside a Fargate container:
curl --connect-timeout 2 http://169.254.169.254/latest/meta-data/
# Result: Connection timed out (169.254.169.254 is intentionally blackholed)
```

### ECS Task Metadata Endpoint v4
Instead of IMDS, the Fargate hypervisor injects a link-local metadata service at `169.254.170.2`:

```text
http://169.254.170.2/v4/
```

The ECS agent injects environment variables into every container:
- `AWS_CONTAINER_CREDENTIALS_RELATIVE_URI`: Path to task IAM credentials (e.g., `/v4/credentials/uuid-string`).
- `ECS_CONTAINER_METADATA_URI_V4`: Base URL for task and container telemetry (e.g., `http://169.254.170.2/v4/uuid-string`).

### Querying Metadata and Docker Stats
Containers can inspect their own resource utilization and network interface mapping by querying this endpoint directly:

```bash
# Query task-level metadata (Task ARN, network interface, VPC IP):
curl -s "${ECS_CONTAINER_METADATA_URI_V4}/task" | jq '{TaskARN, Containers: [.Containers[].Name], Networks: .Containers[0].Networks}'

# Query live container metrics (CPU, Memory, Network bytes):
curl -s "${ECS_CONTAINER_METADATA_URI_V4}/task/stats" | jq '.[].memory_stats.usage'
```

---

## 4. Disallowed Primitives and Architectural Alternatives

Because Fargate enforces hypervisor and kernel isolation, several low-level Linux and Kubernetes primitives cannot be executed:

| Disallowed Primitive | Reason in Fargate | Architectural Alternative |
|---|---|---|
| `privileged: true` | Privileged containers could break out of cgroup boundaries and attempt hypervisor escapes. | Run non-root containers with standard POSIX capabilities. If custom network manipulation is needed, run on EC2. |
| Host bind mounts (`/var/run/docker.sock`) | The underlying microVM filesystem is ephemeral and isolated; there is no shared Docker daemon. | Use multi-stage Docker builds in CI/CD pipelines (e.g., AWS CodeBuild or GitHub Actions) rather than Docker-in-Docker sidecars. |
| Kernel capabilities (`SYS_ADMIN`, `NET_ADMIN`) | Fargate prevents raw socket tampering, network routing table alteration, and kernel module loading. | Implement application-level proxies (e.g., Envoy sidecars) rather than low-level `iptables` mangling. |
| Kubernetes DaemonSets | DaemonSets guarantee one Pod per node. On Fargate, there are no customer nodes; every Pod is a standalone MicroVM. | Inject monitoring and logging as **sidecar containers** (e.g., AWS Distro for OpenTelemetry or Fluent Bit via FireLens). |
| `hostNetwork` / `hostPort` | There is no shared host network namespace. Every task receives a dedicated ENI. | Bind applications to standard container ports and route via ALB or AWS Cloud Map service discovery. |
| GPUs and specialized accelerators | Fargate compute does not offer NVIDIA CUDA or AWS Inferentia passthrough. | Deploy GPU tasks to ECS EC2 Capacity Providers (e.g., `g4dn`, `g5`) or EKS Karpenter NodePools with GPU instance types. |

---

## 5. Security & Isolation Threat Model Comparison

| Dimension | ECS on EC2 | EKS on EC2 | AWS Fargate (ECS & EKS) |
|---|---|---|---|
| **Virtualization Boundary** | Shared VM (multiple tasks per EC2 instance) | Shared VM (multiple Pods per worker node) | **Dedicated MicroVM per Task / Pod** |
| **Linux Kernel** | Single shared host kernel | Single shared host kernel | **Dedicated kernel per Task / Pod** |
| **Blast Radius of Container Escape** | Entire EC2 host and all co-located tasks | Entire Kubernetes worker node | **Confined to that single MicroVM** |
| **Host Maintenance & Patching** | Operator must rotate AMIs and patch Linux kernel | Operator must rotate AMIs and patch nodes | **AWS manages 100% of host patching transparently** |
| **IMDS Exposure** | Requires IMDSv2 hop limit 1 or host firewall rules | Requires IMDSv2 hop limit 1 or host firewall rules | **IMDS completely inaccessible by design** |
