---
title: What a container actually is
description: A container is a Linux process with a restricted view of the system and enforced resource limits. Prove it on your own machine.
sidebar:
  order: 1
atlas:
  type: lesson
  services: [Fargate]
  status: locally-tested
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-19
  level: beginner
  environment: local
  tested_with:
    - Podman 6.1.3 (rootless, cgroup v2)
    - Linux 7.3 (Fedora 45)
    - python:3.13-alpine image
  competencies:
    - foundations.container.explain
    - foundations.namespaces.inspect
    - foundations.resources.memory-limits
  references:
    - title: namespaces(7), Linux manual page
      url: https://man7.org/linux/man-pages/man7/namespaces.7.html
    - title: cgroups(7), Linux manual page
      url: https://man7.org/linux/man-pages/man7/cgroups.7.html
    - title: Control Group v2, Linux kernel documentation
      url: https://docs.kernel.org/admin-guide/cgroup-v2.html
    - title: Control Group v1, Linux kernel documentation
      url: https://docs.kernel.org/admin-guide/cgroup-v1/
    - title: Kubernetes container runtimes and cgroup drivers
      url: https://kubernetes.io/docs/setup/production-environment/container-runtimes/
    - title: Fargate security considerations for Amazon ECS
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/fargate-security-considerations.html
    - title: OCI Runtime Specification
      url: https://github.com/opencontainers/runtime-spec
  known_limitations:
    - 'Commands were run with rootless Podman. Repeated with Finch (rootful, nerdctl 2.0.3) on 2026-11-21: the container had its own pid, net, mnt and uts namespaces and the same cgroup limits, but on the host its process belonged to root, not to your user (evidence/finch in the repository). Docker wasn''t run.'
    - On macOS and Windows, Docker runs containers inside a Linux VM, so the host-side checks have to be run inside that VM.
---

A container is not a small virtual machine. **A container is an ordinary Linux process.** The kernel gives it a restricted view of the system (namespaces) and enforces limits on the resources it can use (cgroups).

That sentence explains most of the container behaviour you will meet on ECS, EKS, Lambda and AWS Batch: why containers start in milliseconds, why one kernel bug can affect every container on a host, why a memory limit ends in a sudden kill rather than slow swapping, and why "it works on my laptop" can still fail on Fargate.

This lesson proves the claim with four checks you can run yourself.

:::note[What you need]
Linux with Docker or Podman installed. On macOS or Windows, run the host-side commands inside the Docker Desktop or Podman Machine VM. Nothing here touches AWS or costs money.
:::

## 1. The container thinks it is PID 1

Start a container and ask it which processes exist:

```console
$ podman run --rm docker.io/library/python:3.13-alpine sh -c 'echo "PID of my shell: $$"; ps'
PID of my shell: 1
PID   USER     TIME  COMMAND
    1 root      0:00 sh -c echo "PID of my shell: $$"; ps
    2 root      0:00 ps
```

The shell believes it is process 1, the first process on the system, and it can see only one other process. That view comes from a **PID namespace**: the kernel numbers processes separately inside it.

## 2. The host sees an ordinary process

Run a long-lived container and look for it from the host:

```console
$ podman run -d --name ns-demo docker.io/library/python:3.13-alpine sleep 60
$ ps -o pid,user,cmd -C sleep
    PID USER     CMD
  78267 user     sleep 60
```

From the host's point of view, the container's "PID 1" is process 78267, owned by the user who started it, because this was rootless Podman. Nothing in between virtualises a CPU or boots a kernel. The process is *labelled* differently, not *run* differently.

:::caution[Why this matters for security]
Every container on a host shares that host's kernel. A kernel vulnerability, an overly privileged container, or a container that mounts the host's container runtime socket can affect every other workload on the machine. This is why AWS runs each Fargate task in its own isolation boundary instead of letting tasks from different accounts share a kernel, and why untrusted workloads need stronger isolation than a plain container. The [security path](/roadmap/?role=security) builds on this.
:::

## 3. Different namespaces, different world

Every process has a link for each namespace it belongs to. Compare the container with the host:

```console
$ podman run --rm docker.io/library/python:3.13-alpine \
    sh -c 'for n in pid net mnt uts; do readlink /proc/self/ns/$n; done; hostname'
pid:[4026533407]
net:[4026532291]
mnt:[4026533409]
uts:[4026533405]
1aeea5c55054

$ for n in pid net mnt uts; do readlink /proc/self/ns/$n; done; hostname
pid:[4026531836]
net:[4026531833]
mnt:[4026531832]
uts:[4026531838]
fedora
```

Each number identifies a namespace. Because the numbers differ, the container has its own process tree (`pid`), network stack (`net`), filesystem view (`mnt`) and hostname (`uts`). Your numbers will be different; what matters is that the container's numbers don't match the host's.

| Namespace | Isolates | Where you meet it on AWS |
|---|---|---|
| `pid` | Process IDs | Signal handling and PID 1 behaviour in every ECS task and EKS pod |
| `net` | Interfaces, IPs, ports, routes | ECS `awsvpc` mode gives each task its own network namespace and VPC IP address, and so does the Amazon VPC CNI for EKS pods by default |
| `mnt` | Mounted filesystems | Volumes, EFS mounts, read-only root filesystems |
| `uts` | Hostname | Container hostnames in logs |
| `user` | User and group IDs | Rootless runtimes; Kubernetes user namespaces |
| `ipc`, `cgroup`, `time` | Shared memory, cgroup view, clocks | Less often, but they exist |

## 4. Limits are kernel settings, not suggestions

Start a container with half a CPU and 64 MiB of memory, then read the limits from inside it:

```console
$ podman run --rm --memory=64m --cpus=0.5 docker.io/library/python:3.13-alpine \
    sh -c 'echo "memory.max: $(cat /sys/fs/cgroup/memory.max)"; echo "cpu.max: $(cat /sys/fs/cgroup/cpu.max)"'
memory.max: 67108864
cpu.max: 50000 100000
```

- `memory.max` is 67,108,864 bytes, which is exactly 64 MiB. If the processes in this cgroup try to use more, the kernel's OOM killer ends one of them with `SIGKILL`. It does not ask first. The [Exit code 137 incident](/incidents/exit-code-137/) shows what that looks like.
- `cpu.max` of `50000 100000` means 50 ms of CPU time in every 100 ms period, which is half a CPU. Going over this limit does **not** kill anything. The process is *throttled*, which shows up as latency rather than as a crash.

### The cgroup version changes the interface

The limits above use the **unified cgroup v2** interface: one hierarchy, with files such as `memory.max`, `cpu.max` and `cpu.stat`. Older or compatibility configurations can use **cgroup v1**, where controllers are mounted in separate hierarchies and expose different files. For example, memory limits commonly appear as `memory.limit_in_bytes`; CPU quota and period are exposed as `cpu.cfs_quota_us` and `cpu.cfs_period_us`. A host can also have a hybrid setup, so do not infer the version from one file or from the container product name.

Before comparing a limit, record the host/runtime and determine which cgroup filesystem and controller files are visible. Then read the files for the controller actually in use. The value and enforcement need to be interpreted with the matching version's documentation; a v1 path or number is not a direct substitute for the v2 example above. Kubernetes nodes also depend on compatible kubelet and runtime cgroup-driver configuration, so node-level configuration should be checked before changing it.

This lesson's commands and tested output use cgroup v2. The [CPU throttling investigation](/foundations/cpu-limits/) includes measured examples from cgroup v1 and v2 environments; it does not make their filesystem interfaces interchangeable.

Remember this asymmetry: **too little memory kills, too little CPU slows down.** It shapes how you size ECS task definitions and Kubernetes resource requests and limits.

## What to take away

- A container is a process. Namespaces change what it can **see**; cgroups change what it can **use**.
- Containers share the host kernel. Isolation is real but weaker than a VM's, and services such as Fargate add their own boundaries on top.
- A memory limit is enforced by killing; a CPU limit is enforced by throttling.

## Check yourself

<details>
<summary>A teammate says the container "has its own operating system". What is true and what is not?</summary>

The container has its own **userland**: the files from its image, such as Alpine's libc and BusyBox. It does **not** have its own kernel. System calls go to the host kernel, which is why a container built for `linux/arm64` cannot run natively on an `x86_64` host, and why kernel features available on the host decide what the container can do.

</details>

<details>
<summary>Your service has a 512 MiB memory limit and uses about 400 MiB. Latency spikes every few minutes, but nothing restarts. Is memory the likely cause?</summary>

Probably not. Going over a memory limit would kill the process, and you would see restarts. Steady latency spikes without restarts point first at CPU throttling, garbage collection, or a dependency. Check CPU throttling metrics before you add memory.

</details>
