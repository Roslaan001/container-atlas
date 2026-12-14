---
title: Linux container isolation and security controls
description: Inspect container capabilities and no-new-privileges, understand how seccomp and Linux security modules fit, and record what your runtime actually enforces.
sidebar:
  order: 3
atlas:
  type: lesson
  status: draft
  last_reviewed: 2026-12-14
  level: intermediate
  environment: local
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
    - title: Docker run security options
      url: https://docs.docker.com/engine/containers/run/#security
    - title: Finch run command reference
      url: https://runfinch.com/docs/cli-reference/finch_run/
  known_limitations:
    - The local exercise measures process capability and no-new-privileges state. It does not prove which seccomp profile or Linux Security Module policy the host loaded.
    - AppArmor, SELinux, rootless operation, and the available security profiles depend on the host operating system and container runtime.
    - On macOS and Windows, Finch runs Linux containers in a managed Linux VM. That VM supports Linux container workflows but is not a security boundary between mutually untrusted workloads.
---

A container uses the host Linux kernel. Namespaces give a process a restricted view of resources, and cgroups account for and limit resource use. Those mechanisms are useful isolation tools, but they do not by themselves make every container safe to run with broad privileges.

Container security is a set of separate controls. A good review asks what each control restricts, what the runtime configured, and what evidence shows the process received those restrictions.

## The controls have different jobs

| Control | What it restricts | How to reason about it |
|---|---|---|
| Linux capabilities | A portion of the privileges historically associated with root, such as changing network settings or mounting filesystems | Drop capabilities the process does not need. Running as UID 0 inside a container does not mean every capability is present, and a non-root UID does not replace capability review. |
| seccomp | Which system calls a process may make | The runtime can apply a default or custom filter. A system-call failure alone does not identify seccomp as the cause; capabilities, namespaces, filesystem permissions, and host policy can also deny an operation. |
| no-new-privileges | Whether an exec can gain additional privilege through set-user-ID, set-group-ID, or file capabilities | It prevents privilege gain on later execs; it does not remove privileges the process already has. |
| AppArmor or SELinux | Mandatory access to files, processes, and other host resources under an installed policy | Enforcement and profile availability depend on host configuration. Do not assume a profile is active because an image or manifest names one. |
| User and mount namespaces | The process identity view and filesystem mount view | These affect how IDs and mounts appear, but the mapping and runtime mode matter. A host path mounted writable still exposes that path to the container. |

No single row is a complete security boundary. In particular, never use privileged mode as a general fix for an operation denied by the kernel. Find which control denied the operation, then grant only what the workload needs.

## Compare runtime evidence

This exercise uses Finch as the primary command line. It also works with Docker where the runtime supports the same options. It creates no AWS resources. Pulling the image uses local disk and network bandwidth.

Record the host operating system, CPU architecture, runtime name, and runtime version. Use a disposable image and keep the commands local:

~~~console
$ finch version
$ finch pull docker.io/library/alpine:3.22
$ finch image inspect docker.io/library/alpine:3.22
~~~

Record the resolved image digest from the inspect output. The tag is convenient for the command; the digest identifies the exact image that your runtime pulled.

First inspect the process state with the runtime's ordinary defaults:

~~~console
$ finch run --rm docker.io/library/alpine:3.22 sh -c 'grep -E "^(CapInh|CapPrm|CapEff|CapBnd|NoNewPrivs):" /proc/self/status'
~~~

Then remove all Linux capabilities and prevent later privilege gain:

~~~console
$ finch run --rm --cap-drop=ALL --security-opt no-new-privileges docker.io/library/alpine:3.22 sh -c 'grep -E "^(CapInh|CapPrm|CapEff|CapBnd|NoNewPrivs):" /proc/self/status'
~~~

For Docker, replace finch with docker. Do not run both commands with elevated host privileges just to make the output look different.

In the hardened run, CapEff should be all zeroes and NoNewPrivs should be 1. Compare all five fields rather than expecting the baseline to match a sample: default capabilities vary between runtimes, versions, and rootless or rootful configuration. If the CLI rejects an option or the observed result differs, save the exact runtime version and output and investigate its documented behavior before drawing a conclusion.

These values show the process's capability sets and no-new-privileges bit. They do not show which seccomp filter was loaded, whether AppArmor or SELinux is enforcing, or whether the application works after losing a capability. For those controls, inspect runtime and host configuration using the documentation for the platform you are actually running.

## Apply the evidence to a workload

Use the [image-hardening lesson](/docker/security-and-optimisation/) and the [non-root container guide](/security/non-root/) to review a real, non-sensitive container image. Write down:

1. Which capabilities the application needs, if any, and why.
2. Whether it can run as a non-root UID with all capabilities dropped.
3. Whether no-new-privileges is compatible with its entrypoint and helper programs.
4. Which seccomp and AppArmor/SELinux policy is actually applied by the target runtime.
5. One test that checks application behavior after hardening, not just that the container starts.

Do not infer that a denied operation was blocked by seccomp until you have separated capability, namespace, file-permission, and host-policy explanations. Do not relax a profile or add a capability without documenting the required operation and a narrower alternative.

## Limits across platforms

Linux containers share a kernel with the Linux host that runs them. Finch on macOS or Windows runs that Linux workload in Finch's managed VM; the VM exists to provide a Linux environment for containers and should not be treated as a tenant isolation boundary. Rootless containers reduce some host privileges but do not make hostile code harmless.

Amazon ECS and EKS add service-specific identity, networking, and isolation behavior. A local inspection teaches the Linux controls, but it does not prove what a managed AWS service configures. Follow the relevant service security documentation before making a production claim.

## Check yourself

Why is CapEff=0000000000000000 useful evidence but not enough to conclude that a container is secure?

It shows the process currently has no effective Linux capabilities. It does not establish the seccomp filter, LSM policy, user or mount namespace configuration, writable host mounts, runtime vulnerabilities, or application behavior. Security is a set of controls whose configuration and effect must be checked separately.
