---
title: Docker networking and service discovery
description: Understand bridge networks, port publication, container DNS and the common causes of connection failures.
sidebar:
  order: 4
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: beginner
  environment: conceptual
  competencies: [docker.networking.connect]
  references:
    - title: Docker networking overview
      url: https://docs.docker.com/engine/network/
    - title: Bridge network driver
      url: https://docs.docker.com/engine/network/drivers/bridge/
    - title: Docker Compose networking
      url: https://docs.docker.com/compose/how-tos/networking/
  known_limitations:
    - Host and overlay networking differ across Docker platforms; examples use a local user-defined bridge network or Compose network.
---

## Learning objectives

- Explain a container's network namespace and user-defined bridge.
- Distinguish container-to-container communication from publishing a host port.
- Diagnose service-name, listener and port-mapping errors separately.

## Network and port paths

Each container gets its own network namespace (its own virtual interface, IP address, routes, and loopback device). Containers attached to a user-defined bridge can reach one another across their namespaces on that network. Docker provides service/container name resolution on supported user-defined networks. A container's private address can change when it is recreated; applications should connect by stable service name rather than saving a temporary IP.

Publishing a port creates a host-to-container path. `-p 127.0.0.1:8080:80` publishes container port 80 on host loopback port 8080. Without an explicit host address, publication may listen on broader host interfaces, depending on platform and configuration. A process must still listen on the container port and appropriate interface.

```sh
docker network create atlas-demo
docker run -d --name web --network atlas-demo nginx:alpine
docker run --rm --network atlas-demo busybox:1.36 wget -qO- http://web
```

This local demonstration may download images and create a network/container. It is an example, not a tested lab. `--rm` removes the temporary client container; clean up the named `web` container and network after inspecting them (`docker stop web && docker rm web && docker network rm atlas-demo`). Avoid relying on an unpinned tag for repeatable production builds.

## Common failures

- **Name does not resolve:** check both containers share the intended user-defined network and use the service/container name.
- **Connection refused:** name/address likely led somewhere, but no process accepted the port; verify listener and container port.
- **Timeout:** check network membership, routes, host firewall, packet filtering and application health.
- **Works inside, not from host:** check port publication, host binding address and host firewall.
- **Works on host, not in another container:** do not use `localhost` for another container; `localhost` means the current network namespace.

## Security and exercise

Containers on a shared network can generally communicate unless policy/platform controls say otherwise. Create networks around trust boundaries and publish only required ports. Exercise with two disposable local containers: test name resolution and HTTP, then recreate the server and confirm clients use its name rather than a saved IP. Remove the containers and network afterward.

Next: [storage and Docker Compose](/docker/storage-and-compose/).
