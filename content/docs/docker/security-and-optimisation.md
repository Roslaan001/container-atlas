---
title: Docker security and image optimisation
description: Reduce image attack surface and size while keeping builds traceable and container privileges limited.
sidebar:
  order: 6
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: intermediate
  environment: conceptual
  competencies: [docker.security.optimize]
  references:
    - title: Docker build best practices
      url: https://docs.docker.com/build/building/best-practices/
    - title: Docker multi-platform builds
      url: https://docs.docker.com/build/building/multi-platform/
    - title: NIST Application Container Security Guide SP 800-190
      url: https://csrc.nist.gov/pubs/sp/800/190/final
    - title: OCI Image Specification
      url: https://github.com/opencontainers/image-spec
  known_limitations:
    - Distroless, minimal and scratch images trade a smaller package surface for reduced interactive debugging tools; validate runtime needs before adopting them.
---

## Learning objectives

- Identify common image risks and separate build-time from runtime dependencies.
- Build for an intended architecture and select a traceable release reference.
- Reduce privileges and image contents without breaking required application behavior.

## Image size and provenance

Image size affects transfer time, storage and often startup experience, but the smallest image is not automatically the safest or easiest to operate. Remove build tools and package caches that are not needed at runtime, use a deliberate base image update policy, and inspect what is actually included. Multi-stage builds help separate build and runtime contents; `.dockerignore` prevents accidental context inclusion.

Tags are labels and can move. Pinning by digest makes an input immutable; a release tag plus recorded digest improves human readability and traceability. Rebuild and update dependencies when fixes become available—immutability alone can preserve vulnerable content.

Multi-platform builds can publish an image index with per-platform manifests, such as `linux/amd64` and `linux/arm64`. Confirm the target architecture and inspect the result; emulation is useful but can be slower or behave differently than native builds.

## Runtime hardening

Run as a non-root UID when the application and filesystem allow it. Drop Linux capabilities not needed, avoid privileged mode and unnecessary host mounts, use read-only filesystems where feasible, and set CPU/memory controls based on measured needs. Security controls must be tested with the app's actual file, network and signal behavior.

Scan images for known vulnerabilities, but interpret findings using package reachability, exploitability, base-image support and fix availability. A clean scan is not proof of no vulnerability. Never store credentials in image layers, build arguments or labels; use approved secret mechanisms and restrict access to build logs and artifacts.

## Exercise and troubleshooting

Compare an application image before and after multi-stage build. Record image size, base image, packages retained and supported platforms. Check whether the application can run as a non-root user and whether it writes to expected directories. Do not label the build verified unless you ran it.

`exec format error` (`ENOEXEC`) may indicate an architecture mismatch, an unrecognised binary format, or a script missing a valid `#!` shebang (missing execute permissions instead return `permission denied` / `EACCES`). A permission error after switching to non-root may reveal a required writable path; fix ownership or use a safer writable location rather than reverting to root automatically.

Next: [OCI specifications and runtimes](/docker/oci-and-runtimes/).
