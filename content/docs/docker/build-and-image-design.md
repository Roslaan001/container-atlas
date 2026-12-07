---
title: Build and design Docker images
description: Learn Dockerfiles, build contexts, layers, cache, multi-stage builds, tags and versioning.
sidebar:
  order: 2
atlas:
  type: lesson
  status: draft
  last_reviewed: 2026-12-07
  level: beginner
  environment: conceptual
  competencies: [docker.build.images]
  references:
    - title: Dockerfile reference
      url: https://docs.docker.com/reference/dockerfile/
    - title: Build context
      url: https://docs.docker.com/build/concepts/context/
    - title: Build cache optimization
      url: https://docs.docker.com/build/cache/optimize/
    - title: Multi-stage builds
      url: https://docs.docker.com/build/building/multi-stage/
  known_limitations:
    - Build behavior depends on the selected builder, BuildKit configuration, base image and target platform.
---

## Learning objectives

- Explain Dockerfile instructions, the build context and cache reuse.
- Build a multi-stage image that keeps build tools out of the runtime stage.
- Choose an immutable release identifier and inspect image size and architecture.

## Dockerfile and context

The build context is the set of files made available to the builder. `docker build -t catalog:dev .` sends the current directory context, subject to `.dockerignore`. Keep contexts small: do not send `.git`, local caches, test output, credentials or unrelated files.

```dockerfile
FROM node:22-alpine AS build
WORKDIR /src
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /src/dist ./dist
USER 10001:10001
CMD ["node", "dist/server.js"]
```

This illustrates stage separation, not a universal production Dockerfile. It assumes the application actually creates `dist/server.js`, supports the chosen runtime image and can write to the required paths as UID 10001. Verify those assumptions for the app. Copy dependency manifests before source when that allows dependency installation to reuse cache; order instructions so frequently changing files do not invalidate expensive stable steps.

Each filesystem-changing instruction can contribute a layer. The builder can reuse cached work when relevant inputs and instructions match, but cache is an optimization, not a correctness guarantee. BuildKit features and secret mounts should be consulted in current docs before use.

## Tags and platforms

Tags are mutable names unless a registry enforces immutability. A human tag such as `1.4.2` is useful, but deployments should be traceable to a unique build or image digest. Avoid relying on `latest` to identify a release. A multi-platform image index can refer to separate architecture-specific manifests; a tag alone does not mean every requested CPU architecture is available.

## Expected checks and troubleshooting

```sh
docker build --tag catalog:dev .
docker image inspect catalog:dev
docker history catalog:dev
```

These commands show build progress, image metadata and layer history. Exact output varies by builder and image; no output is asserted here as executed. If cache misses unexpectedly, review changed inputs and Dockerfile instruction order. If `COPY` fails, check context root, ignore rules and case-sensitive paths.

## Security and exercise

Never pass a secret with `ARG` or bake it into a layer; later layers or image history can retain it. Use supported secret mechanisms at build time and avoid copying credentials into the context. Pin base images according to a patch/update policy, scan results and reproducibility needs.

Exercise: adapt a Dockerfile for a small application, add `.dockerignore`, compare `docker image ls` before/after a multi-stage build and explain which tools remain in the runtime. Do not claim the size comparison without running the build locally.

Next: [run and diagnose containers](/docker/run-and-diagnose/).
