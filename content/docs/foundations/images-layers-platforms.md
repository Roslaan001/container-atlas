---
title: Images, layers and platforms
description: What a container image is made of, why layers make builds and pulls fast, and why every image is built for one CPU architecture.
sidebar:
  order: 2
atlas:
  type: lesson
  services: [Fargate]
  status: locally-tested
  verified_by: [Roslaan001]
  last_reviewed: 2026-12-15
  level: beginner
  environment: local
  tested_with:
    - Podman 6.1.3 on x86_64, no arm64 emulation installed
    - python:3.13-alpine image (Python 3.13.18, Alpine 3.24.4)
  competencies:
    - foundations.images.layers
    - foundations.images.platforms
  references:
    - title: OCI Image Format Specification
      url: https://github.com/opencontainers/image-spec
    - title: OCI Image Layer Filesystem Changeset
      url: https://github.com/opencontainers/image-spec/blob/main/layer.md
    - title: OCI Image Index Specification
      url: https://github.com/opencontainers/image-spec/blob/main/image-index.md
    - title: Linux Overlay Filesystem
      url: https://docs.kernel.org/filesystems/overlayfs.html
    - title: Docker OverlayFS storage driver
      url: https://docs.docker.com/engine/storage/drivers/overlayfs-driver/
    - title: Docker storage drivers
      url: https://docs.docker.com/engine/storage/drivers/
    - title: Introducing multi-architecture container images for Amazon ECR
      url: https://aws.amazon.com/blogs/containers/introducing-multi-architecture-container-images-for-amazon-ecr
    - title: Amazon ECS task definition parameters (runtimePlatform)
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task_definition_parameters.html
    - title: Create a Lambda function using a container image
      url: https://docs.aws.amazon.com/lambda/latest/dg/images-create.html
  known_limitations:
    - Commands were run with Podman. Docker shows the same information, but some command names and output formats differ (for example `docker buildx imagetools inspect` instead of `podman manifest inspect`).
    - The OverlayFS section explains a common implementation model; this update did not inspect the host's storage driver or snapshotter. Runtime and platform implementations vary.
---

In [What a container actually is](/foundations/what-is-a-container/) you saw that a container is a process. This lesson covers where that process's files come from: the **image**.

If a workload has already launched and then stops, see [Diagnose common container failures from evidence](/foundations/diagnose-container-failures/).

You need three ideas: **layers**, the **manifest** that lists them, and the **platform** an image is built for. The third one causes one of the most common first-deployment failures on Fargate and Lambda.

## An image is a stack of layers

Build a tiny application on top of the official Python image:

```dockerfile title="Dockerfile"
FROM docker.io/library/python:3.13-alpine
COPY app.py /app/app.py
CMD ["python", "/app/app.py"]
```

Then look at how the result was put together:

```console
$ podman history localhost/orders-api:amd64 --format 'table {{.ID}} {{.Size}} {{.CreatedBy}}'
ID            SIZE        CREATED BY
5f2983de3730  0B          /bin/sh -c #(nop) CMD ["python", "/app/app...
<missing>     2.56kB      /bin/sh -c #(nop) COPY file:39597d785c013f...
67fd5f7b4b12  0B          CMD ["python3"]
<missing>     5.12kB      RUN /bin/sh -c set -eux;   for src in idle3...
<missing>     37.7MB      RUN /bin/sh -c set -eux;               apk add --no-ca...
<missing>     0B          ENV PYTHON_SHA256=abb0102e6d4ae027509bcb82...
<missing>     0B          ENV PYTHON_VERSION=3.13.18
<missing>     0B          ENV GPG_KEY=7169605F62C751356D054A26A821E6...
<missing>     1.54MB      RUN /bin/sh -c set -eux;   apk add --no-cac...
3ea06e4cb95e  0B          ENV LANG=C.UTF-8
<missing>     0B          ENV PATH=/usr/local/bin:/usr/local/sbin:/u...
<missing>     0B          CMD ["/bin/sh"]
<missing>     8.71MB      ADD alpine-minirootfs-3.24.4-x86_64.tar.gz...
```

Read it from the bottom up. Each instruction that changes files (`ADD`, `RUN`, `COPY`) adds a **layer**, a compressed archive of the files it added or changed. Instructions like `ENV` and `CMD` only change the image's metadata, so they show `0B`. Our `COPY` added a 2.56 kB layer on top of everything the Python image already had.

Now compare the layer lists of our image and its base image:

```console
$ podman image inspect localhost/orders-api:amd64 --format '{{range .RootFS.Layers}}{{println .}}{{end}}'
sha256:75f1d9657d880da5f75298e8f40e9928bb6e260c50d26f97af196845307e3064
sha256:243746bedf72c509c73bf0830b139ea014164f998303776315aff78c64d9db02
sha256:228d5db3371529ac0f180ac55b7e6d67ca684b63e209bd4efa43915b488bd224
sha256:3610c924b814aaf0b682c6f647d0f098df0ff1085c6fe392fe3674829d19b546
sha256:8f728fefaae824dc829dbdcd28d28cc9f4cc2caaf4b02dace218875a011e3d59

$ podman image inspect docker.io/library/python:3.13-alpine --format '{{range .RootFS.Layers}}{{println .}}{{end}}'
sha256:75f1d9657d880da5f75298e8f40e9928bb6e260c50d26f97af196845307e3064
sha256:243746bedf72c509c73bf0830b139ea014164f998303776315aff78c64d9db02
sha256:228d5db3371529ac0f180ac55b7e6d67ca684b63e209bd4efa43915b488bd224
sha256:3610c924b814aaf0b682c6f647d0f098df0ff1085c6fe392fe3674829d19b546
```

The first four layers are **identical**, digest for digest. Layers are identified by the hash of their content, which has three consequences you will rely on constantly:

- **Builds are cached per layer.** Change `app.py`, and only the `COPY` layer and the layers after it are rebuilt. This is why dependency installation goes *before* copying application code in a well-ordered Dockerfile.
- **Pushes and pulls skip layers the other side already has.** Pushing a new version of `orders-api` uploads a few kilobytes, not the whole Python runtime.
- **Layers are shared on disk.** Ten images built on the same base store that base once.

At a logical level, the container sees one filesystem assembled from the image's read-only content and a container-scoped writable layer. Anything written only to that container layer is lost when the container is removed, which is why data that must outlive it belongs in a volume, database or object storage.

### Image layers and OverlayFS are different layers of the stack

An OCI image layer is a portable filesystem **changeset**: additions, modifications and deletion markers relative to earlier changesets. It is not an OverlayFS directory or a mounted filesystem by definition. A runtime can unpack or snapshot those changesets using its chosen storage implementation.

On Linux, Docker's `overlay2` storage driver is one common example. It presents lower (read-only image) directories and an upper (container write) directory as a merged view. A file that exists only in a lower directory can be read without copying it. The first time a process modifies an existing lower-layer file, OverlayFS may **copy it up** into the upper directory, then apply the write there. This first write can add latency and consume space proportional to the copied file, even if the application changes only a small part. Later writes to that upper copy do not repeat the initial copy-up.

Removing a lower-layer file cannot edit the immutable image content. In OverlayFS, a whiteout records that the lower name should be hidden in the merged view. OCI layer archives also use whiteout entries to encode deletions in a changeset; the OCI representation and the host filesystem's OverlayFS whiteout mechanics are related concepts, not interchangeable storage formats.

This distinction helps explain two practical behaviors:

- A file written only to a container's writable layer is tied to that container's lifecycle. Removing and recreating the container starts a fresh writable layer.
- Write-heavy or persistent application data should use an appropriate mount or external data service. A volume is mounted into the container and managed separately from its writable layer; review its access, backup and cleanup lifecycle.

The model above describes OverlayFS and Docker's `overlay2` driver specifically. Container engines and desktop environments can use other drivers, snapshotters or virtual machines. Check the active runtime's supported inspection tools instead of assuming that a particular host directory layout, mount option or driver is present.

## The manifest ties it together

A registry does not store "an image" as one file. It stores:

- **layers** (the archives above),
- a **config** (environment variables, the default command, the working directory, and the **OS and CPU architecture**), and
- a **manifest** that lists the config and the layers by digest.

Pulling an image means fetching the manifest, then the config and any layers you don't already have. A tag like `:3.13-alpine` is just a movable name that points at a manifest. A digest like `@sha256:…` always points at exactly the same content, which is why production deployments should pin digests or immutable tags.

## Every image is built for one platform

Look at the config of two builds of the same Dockerfile:

```console
$ podman build --platform linux/amd64 -t localhost/orders-api:amd64 .
$ podman build --platform linux/arm64 -t localhost/orders-api:arm64 .

$ podman image inspect localhost/orders-api:amd64 --format '{{.Os}}/{{.Architecture}}'
linux/amd64
$ podman image inspect localhost/orders-api:arm64 --format '{{.Os}}/{{.Architecture}}'
linux/arm64
```

The `python` binary inside each image is compiled machine code for one instruction set: x86-64 (`amd64`) or 64-bit Arm (`arm64`). Because a container uses the **host's** kernel and CPU directly, an `arm64` binary cannot run natively on an `x86_64` host:

```console
$ uname -m
x86_64
$ podman run --rm localhost/orders-api:amd64
orders-api starting on x86_64
$ podman run --rm localhost/orders-api:arm64
WARNING: image platform (linux/arm64/v8) does not match the expected platform (linux/amd64)
{
  "msg": "exec container process `/usr/local/bin/python`: Exec format error",
  "level": "error",
  "time": "2026-11-19T19:05:23.701927Z"
}
```

`Exec format error` is the kernel saying "this file is not a program I can run on this CPU".

:::caution[Emulation hides this]
If your machine has CPU emulation registered (QEMU with `binfmt_misc`, which Docker Desktop sets up on macOS and Windows), the `arm64` image would have **run**, only slower. The mismatch would stay hidden until the image reached a platform without emulation, such as AWS Fargate or Lambda. The host for this lesson deliberately has no emulation.
:::

## Multi-platform images: the index

Many public images are published for several platforms under one tag. The tag then points at an **index** (also called a manifest list) instead of a single manifest:

```console
$ podman manifest inspect docker.io/library/python:3.13-alpine
application/vnd.oci.image.index.v1+json
  linux/amd64
  unknown/unknown
  linux/arm/v6
  unknown/unknown
  linux/arm/v7
  unknown/unknown
  linux/arm64/v8
  unknown/unknown
  linux/386
  ...
```

The output is summarised: the real command prints JSON. When a runtime pulls a tag that points at an index, it picks the entry that matches its own platform. That is how the same `FROM python:3.13-alpine` line worked for both of our builds. The `unknown/unknown` entries are not images at all. They are attestations, such as build provenance, that some build tools attach by default.

## Where this meets AWS

| Service | How the platform is chosen | What we verified |
|---|---|---|
| **ECS on Fargate** | `runtimePlatform.cpuArchitecture` in the task definition: `X86_64` (the default) or `ARM64` | A single-platform `arm64` image is pulled and then fails to start. An index with no `amd64` entry fails to pull. See the [exec format error incident](/incidents/exec-format-error/). |
| **Lambda** | The function's `Architectures`: `x86_64` (the default) or `arm64` | Lambda accepts single-platform images only. It rejected a multi-platform index at create time. An `arm64` image on an `x86_64` function deployed successfully and then failed on every invoke. |
| **EKS** | Each node's CPU. A pod lands on whatever node the scheduler picks unless you constrain it. | On an `amd64` node, an `arm64` image fails with the same `exec format error`. EKS Auto Mode's built-in NodePool only offers `amd64` nodes, so an `arm64` pod stays `Pending` until you add a NodePool that allows it. |

**Rule of thumb:** know the architecture of every place your image will run, build for exactly that with an explicit `--platform`, and check it with `inspect` before you deploy.

## Check yourself

<details>
<summary>You change one line in <code>app.py</code> and push again. Roughly how much data is uploaded, and why?</summary>

Only the layers that changed: the `COPY` layer (a few kilobytes) and the new config and manifest. The base image layers already exist in the registry, identified by the same digests, so they are skipped.

</details>

<details>
<summary>An image runs on your Apple Silicon laptop and fails on Fargate with "exec format error". Which two settings do you compare?</summary>

The image's architecture (`inspect` → `Architecture`, which will be `arm64` if it was built on Apple Silicon without `--platform`) and the task definition's `runtimePlatform.cpuArchitecture` (`X86_64` if not set). Either rebuild with `--platform linux/amd64`, or deliberately run on `ARM64` Fargate.

</details>
