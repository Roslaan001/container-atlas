---
title: Build and design Docker images
description: Learn Dockerfiles, build contexts, layers, cache, multi-stage builds, tags and versioning.
sidebar:
  order: 2
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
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
    - title: Docker build secrets
      url: https://docs.docker.com/build/building/secrets/
    - title: Docker multi-platform builds
      url: https://docs.docker.com/build/building/multi-platform/
    - title: npm ci and production dependency installation
      url: https://docs.npmjs.com/cli/v10/commands/npm-ci/
  known_limitations:
    - Build behavior depends on the selected builder, BuildKit configuration, base image and target platform.
---

## Learning objectives

- Explain Dockerfile instructions, the build context and cache reuse.
- Build a multi-stage image that keeps build tools out of the runtime stage.
- Choose an immutable release identifier and inspect image size and architecture.

## Dockerfile and context

The build context is the set of files available to the builder. In `docker build -t catalog:dev .`, the final dot selects the current directory as the context root. Add a `.dockerignore` at that root to exclude local artifacts such as `.git`, `node_modules`, `dist` and test output. Keep credentials out of the build context.

```dockerfile
FROM node:22-alpine AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /src/dist ./dist
USER 10001:10001
CMD ["node", "dist/server.js"]
```

This example assumes a Node.js application with a committed `package-lock.json` and a build script that creates `dist/server.js`. The runtime stage installs production dependencies and copies the build output. If a dependency needs native build tools or additional system libraries, adapt the stages for that dependency. The server runs as UID 10001, so give that user access to any paths the app needs to write. Copy the dependency manifests before the application source so source-only changes can reuse the dependency installation step.

Instructions such as `RUN` and `COPY` can add filesystem layers. The builder can reuse cached work when relevant inputs and instructions match. A cached `RUN` step can also reuse an earlier download, so plan how you refresh external inputs.

## Tags and platforms

Tags are mutable names unless a registry enforces immutability. A human tag such as `1.4.2` is useful, but deployments should be traceable to a unique build or image digest. Avoid relying on `latest` to identify a release. A multi-platform image index can refer to separate manifests for different operating systems and CPU architectures. Check that the release includes the platform where it will run.

## Expected checks and troubleshooting

```sh
docker build --tag catalog:dev .
docker image inspect catalog:dev
docker history catalog:dev
```

Use the build output to see which steps ran or used cache, `docker image inspect` to read image metadata such as the OS and architecture, and `docker history` to review layer history. If cache misses unexpectedly, review changed inputs and Dockerfile instruction order. If `COPY` fails, check context root, ignore rules and case-sensitive paths.

## Security and exercise

Pass build credentials using BuildKit secret mounts, which make them available to a specific build step. Keep them out of `ARG`, `ENV` and files written into image layers. Deleting a file in a later layer can leave its contents in an earlier layer. Pin base images according to a patch/update policy, scan results and reproducibility needs.

For practice, adapt the Dockerfile to a small app and add a `.dockerignore`. Build both the build stage and the final image under distinct local tags, using `docker build --target build` for the build stage. Compare their sizes with `docker image ls` and check which dependencies and tools are present in the final image.

Next: [run and diagnose containers](/docker/run-and-diagnose/).
