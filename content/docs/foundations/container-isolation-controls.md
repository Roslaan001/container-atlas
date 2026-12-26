---
title: Linux container isolation and security controls
description: Inspect container capabilities and no-new-privileges, understand how seccomp and Linux security modules fit, and record what your runtime actually enforces.
sidebar:
  order: 3
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: intermediate
  environment: conceptual
  competencies:
    - foundations.container.isolation-controls
    - foundations.namespaces.inspect
    - foundations.linux.permissions
    - docker.security.optimize
  references:
    - title: capabilities(7), Linux manual page
      url: https://man7.org/linux/man-pages/man7/capabilities.7.html
    - title: seccomp(2), Linux manual page
      url: https://man7.org/linux/man-pages/man2/seccomp.2.html
    - title: Linux kernel seccomp filter documentation
      url: https://docs.kernel.org/userspace-api/seccomp_filter.html
    - title: No New Privileges Flag
      url: https://docs.kernel.org/userspace-api/no_new_privs.html
    - title: proc_pid_status(5), Linux manual page
      url: https://man7.org/linux/man-pages/man5/proc_pid_status.5.html
    - title: Docker Engine security
      url: https://docs.docker.com/engine/security/
    - title: Docker run security options
      url: https://docs.docker.com/reference/cli/docker/container/run/#security-opt
    - title: Finch run command reference
      url: https://runfinch.com/docs/cli-reference/finch_run/
    - title: Finch architecture
      url: https://runfinch.com/architecture/
    - title: nerdctl command reference
      url: https://github.com/containerd/nerdctl/blob/main/docs/command-reference.md#nerdctl-run
  known_limitations:
    - The Finch and Docker commands on this page were reviewed against upstream documentation and have not yet been executed as a recorded local run.
    - The exercise inspects process capability and no-new-privileges state. It does not prove which seccomp profile or Linux Security Module policy the host loaded.
    - AppArmor, SELinux, rootless operation, and the available security profiles depend on the host operating system and container runtime.
    - On macOS and Windows, inspect the Linux environment Finch uses. Containers in the same Finch Linux environment share its kernel, so that Linux environment is not a multi-tenant security boundary.
---

Linux containers use the kernel of the Linux system they run on. Namespaces give processes different views of system resources, and cgroups account for and limit resource use. Capability, system-call and access policies constrain what those processes can do.

For the exercise, use a working local Finch or Docker installation and know how to run a container from an image. You will compare the capability sets and no-new-privileges flag of two container runs and identify which policies require separate evidence.

## The controls have different jobs

| Control | What it restricts | How to reason about it |
|---|---|---|
| Linux capabilities | A portion of the privileges historically associated with root, such as changing network settings or mounting filesystems | Drop capabilities the process does not need. Running as UID 0 inside a container does not mean every capability is present, and a non-root UID does not replace capability review. |
| seccomp | Which system calls a process may make | The runtime can apply a default or custom filter. If a system call fails, check for denials from capabilities, namespaces, filesystem permissions and host policy as well as seccomp. |
| no-new-privileges | Whether an exec can gain additional privilege through set-user-ID, set-group-ID, or file capabilities | Existing privileges remain available to the process. |
| AppArmor or SELinux | Mandatory access to files, processes, and other host resources under an installed policy | Enforcement and profile availability depend on host configuration. Do not assume a profile is active because an image or manifest names one. |
| User and mount namespaces | The process identity view and filesystem mount view | These affect how IDs and mounts appear, but the mapping and runtime mode matter. A writable bind mount gives the container access to the selected host path, subject to its permissions and applicable policy. |

When an operation is denied, identify the control responsible and grant only what the workload needs. Privileged mode relaxes multiple controls at once.

## Compare runtime evidence

This exercise uses Finch as the primary command line. It also works with Docker where the runtime supports the same options. It creates no AWS resources. Pulling the image uses local disk and network bandwidth.

Record the host operating system, CPU architecture, runtime name and version. Pull the Alpine image from Docker Hub and inspect its metadata.

~~~console
$ finch version
$ finch pull docker.io/library/alpine:3.22
$ finch image inspect docker.io/library/alpine:3.22
~~~

Record the digest from `RepoDigests` and the operating system and architecture from the inspect output. A tag can move. The repository digest identifies the registry object and the platform records which variant ran if that object is a multi-platform index.

First inspect the state of the `grep` process inside a container with the runtime's default settings. On Linux, `/proc/self/status` refers to the process that reads it.

~~~console
$ finch run --rm docker.io/library/alpine:3.22 sh -c 'grep -E "^(CapInh|CapPrm|CapEff|CapBnd|NoNewPrivs):" /proc/self/status'
~~~

Run the same check after dropping all capabilities and enabling no-new-privileges.

~~~console
$ finch run --rm --cap-drop=ALL --security-opt no-new-privileges docker.io/library/alpine:3.22 sh -c 'grep -E "^(CapInh|CapPrm|CapEff|CapBnd|NoNewPrivs):" /proc/self/status'
~~~

For Docker, replace `finch` with `docker`. Do not run both commands with elevated host privileges just to make the output look different.

In the hardened run, expect `CapEff` to contain only zeroes and `NoNewPrivs` to be `1`. `CapEff` is the set used for kernel capability checks. `CapPrm` is the permitted set. `CapInh` can contribute capabilities across an exec, and `CapBnd` limits which capabilities the process can gain from a file on exec. The baseline depends on the runtime, version and rootless or rootful configuration. If either run fails or differs from these expectations, record the runtime version and exact output and look up the relevant option.

Use the target platform's runtime and host configuration to identify the loaded seccomp filter and AppArmor or SELinux policy. Test the application separately to see how it behaves with fewer capabilities.

## Apply the evidence to a workload

Use the [image-hardening lesson](/docker/security-and-optimisation/) and the [non-root container guide](/security/non-root/) to review a real, non-sensitive container image. Write down:

1. Which capabilities the application needs, if any, and why.
2. Whether it can run as a non-root UID with all capabilities dropped.
3. Whether no-new-privileges is compatible with its entrypoint and helper programs.
4. Which seccomp and AppArmor/SELinux policy is actually applied by the target runtime.
5. One test that checks application behavior after hardening, not just that the container starts.

## Limits across platforms

On macOS and Windows, the process runs against the kernel in Finch's Linux environment. Workloads in the same Finch Linux environment share that kernel. Rootless operation runs the runtime without host root privileges and changes how container user IDs map to host user IDs, but it does not make untrusted code harmless.

Amazon ECS and EKS have service-specific identity, networking and isolation settings. Use their service documentation and inspect the target deployment to establish which settings apply.

## Check yourself

What can you establish from `CapEff=0000000000000000`, and what would you check next?

The sampled process has no effective Linux capabilities. Check the applied seccomp and Linux Security Module policies, user and mount namespaces, and writable bind mounts separately. Then test the application under those controls.
