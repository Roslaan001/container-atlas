---
title: Writing a good Dockerfile
description: Four changes to a naive Dockerfile, measured. From 1.36 GB and a 19-second rebuild to 138 MB and under a second, and a process that no longer runs as root.
sidebar:
  order: 4
atlas:
  type: lesson
  services: [ECR]
  status: locally-tested
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-19
  level: beginner
  environment: local
  tested_with:
    - Podman 6.1.3 (Buildah) on x86_64
    - python:3.13 and python:3.13-slim images (Python 3.13.18)
    - Flask 3.1.2 and Gunicorn 23.0.0
  competencies:
    - foundations.images.layers
    - foundations.images.dockerfile
  references:
    - title: Dockerfile reference
      url: https://docs.docker.com/reference/dockerfile/
    - title: Docker build cache
      url: https://docs.docker.com/build/cache/
    - title: Multi-stage builds
      url: https://docs.docker.com/build/building/multi-stage/
    - title: Docker build context and .dockerignore
      url: https://docs.docker.com/build/concepts/context/
    - title: Amazon ECR pricing
      url: https://aws.amazon.com/ecr/pricing/
  known_limitations:
    - Timings are the range of three builds of each version on one laptop (Intel Core i7-8850H) on 2026-11-21, with base images already pulled and every first build run with `--no-cache` (evidence/dockerfile-optimisation in the repository). They show relative differences, not absolute numbers you will get.
    - Builds used Podman. Docker BuildKit caches the same way for these Dockerfiles, but its output and timings differ.
---

Most Dockerfiles work. Many are slow to rebuild, huge to push and pull, and run their application as root. None of those problems are visible until you measure.

This lesson takes one small application, a Flask API served by Gunicorn, and changes its Dockerfile one step at a time. Every number below was measured.

## The application

```text
.
├── app/main.py          # Flask app with /healthz and /orders
├── requirements.txt     # flask==3.1.2, gunicorn==23.0.0
└── testdata/fixtures.bin   # 200 MB of test fixtures that should never ship
```

## Version 1: the naive Dockerfile

```dockerfile title="Dockerfile.naive"
FROM docker.io/library/python:3.13
WORKDIR /srv
COPY . .
RUN pip install -r requirements.txt
CMD ["gunicorn", "-b", "0.0.0.0:8080", "app.main:app"]
```

| Measurement | Result |
|---|---|
| Image size | **1,363 MB** |
| First build | 18.4–20.6 s |
| Rebuild after changing one line of `main.py` | **18.2–20.3 s**: it reinstalled every dependency |
| Process runs as | `uid=0(root)` |

`podman history` shows where the size comes from:

```console
$ podman history localhost/orders:naive --format '{{.Size}} {{.CreatedBy}}'
0B     /bin/sh -c #(nop) CMD ["gunicorn", "-b", "...
16.9MB /bin/sh -c pip install -r requirements.txt
210MB  /bin/sh -c #(nop) COPY dir:bcc121fe774e061...
0B     /bin/sh -c #(nop) WORKDIR /srv
```

The application's dependencies are 16.9 MB. `COPY . .` added **210 MB**, almost all of it test fixtures. The rest of the 1.36 GB is the full `python:3.13` base image (1.14 GB), which includes compilers and build tools the application never uses.

## Fix 1: don't send what you don't ship (`.dockerignore`)

```text title=".dockerignore"
testdata/
.git/
__pycache__/
*.pyc
```

Same Dockerfile, with the ignore file: **1,154 MB**, and the build took 11.3–14.0 s instead of 18.4–20.6 s. Everything in the build context is sent to the builder before the first instruction runs, and `COPY . .` copies whatever arrives. `.dockerignore` is the cheapest fix there is, and it also keeps secrets such as `.env` files out of your image.

## Fix 2: a smaller base image

| Base image | Size |
|---|---|
| `python:3.13` | 1.14 GB |
| `python:3.13-slim` | 123 MB |
| `python:3.13-alpine` | 48 MB |

`-slim` keeps the same Debian base and C library as the full image but drops compilers and documentation. That's the safe default for Python. Alpine is smaller still but uses musl instead of glibc, which can break or slow down packages that ship compiled code. Only choose it after testing your dependencies.

## Fix 3: order instructions by how often they change

```dockerfile title="Dockerfile.ordered"
FROM docker.io/library/python:3.13-slim
WORKDIR /srv
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app/ app/
CMD ["gunicorn", "-b", "0.0.0.0:8080", "app.main:app"]
```

| Measurement | Naive | Ordered + slim |
|---|---|---|
| Image size | 1,363 MB | **138 MB** |
| Rebuild after a code change | 18.2–20.3 s | **0.5–0.6 s** |

Each instruction produces a cached layer, and a cache hit requires everything **before** it to be unchanged. In the naive version, `COPY . .` came first, so any code change invalidated the `pip install` layer after it. Copying `requirements.txt` on its own, installing, and only then copying the code means a code change rebuilds just the last layer. Dependencies are rebuilt only when `requirements.txt` changes. See [Images, layers and platforms](/foundations/images-layers-platforms/) for how layers are cached and shared.

`--no-cache-dir` stops pip from storing its download cache inside the image.

## Fix 4: don't run as root

```dockerfile title="Dockerfile.multistage"
# Build stage: install dependencies into a virtual environment.
FROM docker.io/library/python:3.13-slim AS build
RUN python -m venv /venv
COPY requirements.txt .
RUN /venv/bin/pip install --no-cache-dir -r requirements.txt

# Runtime stage: only the virtual environment and the application, running as a non-root user.
FROM docker.io/library/python:3.13-slim
RUN useradd --system --uid 10001 app
COPY --from=build /venv /venv
WORKDIR /srv
COPY app/ app/
USER 10001
ENV PATH=/venv/bin:$PATH
CMD ["gunicorn", "-b", "0.0.0.0:8080", "app.main:app"]
```

```console
$ podman run --rm localhost/orders:naive id
uid=0(root) gid=0(root) groups=0(root)
$ podman run --rm localhost/orders:multistage id
uid=10001(app) gid=999(app) groups=999(app)
```

`USER` sets who the main process runs as. A process running as root inside a container is root in its namespaces, and if it ever escapes or the container is misconfigured, for example with a mounted host directory, root is the worst identity to escape as. A numeric UID such as `10001` also works with Kubernetes `runAsNonRoot` checks, which can't verify a user name.

The image still served requests:

```console
$ curl http://127.0.0.1:18080/healthz
{"status":"ok"}
```

## What multi-stage did **not** do here

This version uses two stages, and the result was **141 MB**, not smaller than the 138 MB single-stage image. That's expected for this application: Flask and Gunicorn are pure Python, so the build stage didn't need any compilers or headers that could be left behind.

Multi-stage builds shrink images when the build needs things the runtime doesn't: compilers for C extensions, `npm` and a frontend toolchain, the Go or Java SDK. A Go service can go from an SDK image of hundreds of megabytes to a runtime image of a few megabytes. When the build and runtime need the same things, multi-stage mostly buys you a cleaner separation, not a smaller image. Measure before assuming.

The multi-stage rebuild after a code change took 5.2–5.5 s, against 0.5–0.6 s for the single-stage version, although every step before `COPY app/` came from the cache. Timing each step showed where it went: in the multi-stage build, each of the two `FROM python:3.13-slim` lines took about 1.6 s, because Podman checked the registry for the base image again; in the single-stage build, `FROM` took about 10 ms. With `podman build --pull=never` the multi-stage rebuild took 2.1 s. If your multi-stage rebuilds feel slow, time the steps before blaming the stages.

## Summary

| Version | Size | Rebuild after code change | Runs as |
|---|---|---|---|
| Naive | 1,363 MB | 18.2–20.3 s | root |
| Naive + `.dockerignore` | 1,154 MB | | root |
| Ordered, `-slim` base | 138 MB | 0.5–0.6 s | root |
| Multi-stage, non-root | 141 MB | 5.2–5.5 s | uid 10001 |

Image size matters on AWS beyond disk space: every new Fargate task and every new EKS node **pulls the image**, so a 1.36 GB image slows down scale-out and deployments. Data transfer from ECR to tasks in the same Region is free, but if tasks pull through a NAT gateway, you pay NAT data processing on every gigabyte.

## Checklist

- [ ] `.dockerignore` excludes tests, fixtures, `.git` and secrets.
- [ ] A `-slim` (or distroless or minimal) base image, pinned to a version, ideally by digest.
- [ ] Dependency manifests copied and installed **before** application code.
- [ ] Package manager caches disabled or removed in the same `RUN` step.
- [ ] `USER` set to a numeric non-root UID.
- [ ] Exec-form `CMD` and `ENTRYPOINT` (`["gunicorn", …]`), so that signals reach your process. See [Handle SIGTERM](/practices/handle-sigterm/).
- [ ] Built for the platform you deploy to. See [exec format error](/incidents/exec-format-error/).
