# Container image security and runtime hardening

Inspect a local image for known package vulnerabilities, investigate the base image and runtime identity, then apply layered image and container controls. The exercise supports Docker and Finch and creates no AWS resources.

## Prerequisites and scope

- Docker with Compose or Finch with Compose, plus `curl`.
- Network access to Docker Hub for the Node and versioned Trivy images, and to Trivy's vulnerability database.
- A POSIX shell. Run all commands from the repository root.

The scanner runs in its own container. It receives the exported image archive read-only and a local Trivy database cache; it does not receive the Docker or Finch socket. Image findings and severity can change when the advisory database updates. The starter uses Node 18, which reached end of life in 2025; Node 26 is an active LTS release. Confirm current support status when you repeat this lab.

Finch supports the Docker Compose command shape used here. Commands use Docker below; Finch equivalents are shown in each section.

## Build and inspect the starter image

Build and start the release candidate. Its port is bound to loopback only:

```sh
docker compose -f labs/forge-codespaces/container-security/compose.yaml build
docker compose -f labs/forge-codespaces/container-security/compose.yaml up -d
curl -fsS http://127.0.0.1:8088/healthz
docker exec atlas-container-security id -u
docker inspect --format 'readOnly={{.HostConfig.ReadonlyRootfs}} capDrop={{json .HostConfig.CapDrop}} securityOpt={{json .HostConfig.SecurityOpt}}' atlas-container-security
```

The health endpoint should respond. The process runs as UID 0, the root filesystem is writable, and the container retains its default capabilities. For Finch, replace `docker compose` with `finch compose`, `docker exec` with `finch exec`, and `docker inspect` with `finch inspect`.

## Scan the exact local image

Export the image from the selected runtime and scan that archive with the versioned Trivy container. The scanner script keeps its vulnerability database under the lab's ignored `.trivy-cache/` directory and removes its temporary archive after each run.

Docker:

```sh
CONTAINER_ENGINE=docker sh labs/forge-codespaces/container-security/scan-image.sh
```

Finch:

```sh
CONTAINER_ENGINE=finch sh labs/forge-codespaces/container-security/scan-image.sh
```

Review the finding ID, package, installed version, fixed version, severity source, and whether a fix is available. Compare the base image with its support lifecycle. Do not suppress findings just to produce a clean report. The exact list and severity can differ across scanner and database versions; a scan with no findings is not proof that an image has no vulnerabilities.

## Apply the hardening changes

Make these changes in the files under `labs/forge-codespaces/container-security/`:

1. Change the Dockerfile base from `node:18-alpine3.18` to the maintained `node:26-alpine` image and add `USER node` before `CMD`.
2. In the Compose service, set `read_only: true`.
3. Add a `/tmp` tmpfs with `rw,noexec,nosuid,size=16m`, drop all Linux capabilities, and enable `no-new-privileges`.
4. Set local exercise bounds with `pids_limit: 64` and `mem_limit: 128m`; these values are lab constraints, not production sizing recommendations.

The app writes a startup probe under `/tmp`, so the bounded tmpfs allows that write while the container root filesystem stays read-only. The service does not need Linux capabilities for this HTTP endpoint.

Rebuild and recreate the service:

```sh
docker compose -f labs/forge-codespaces/container-security/compose.yaml up --build --force-recreate -d
```

Finch:

```sh
finch compose -f labs/forge-codespaces/container-security/compose.yaml up --build --force-recreate -d
```

Finch support depends on the installed Finch and host versions. If `finch compose` panics or the OCI hook fails while publishing this loopback port, record the Finch version and error, then use Docker Compose or Podman Compose for the build and host-port check. The image scan and runtime-control checks can still be run through Finch using the image archive as described above. This is a runtime installation limitation; it does not show that the Compose file or the security controls are invalid. Do not work around a failure by changing host firewall rules or exposing the port on all interfaces.

## Verify the new image and runtime

Run the scan again, then verify identity, container controls, and application behavior:

```sh
CONTAINER_ENGINE=docker sh labs/forge-codespaces/container-security/scan-image.sh
docker exec atlas-container-security id -u
docker inspect --format 'readOnly={{.HostConfig.ReadonlyRootfs}} capDrop={{json .HostConfig.CapDrop}} securityOpt={{json .HostConfig.SecurityOpt}}' atlas-container-security
curl -fsS http://127.0.0.1:8088/healthz
```

Expected runtime evidence: the process has a non-zero UID, `readOnly=true`, `capDrop` includes `ALL`, `securityOpt` includes `no-new-privileges`, and the health endpoint reports `tmpWritable: true`. Compare the two scans and explain any findings that remain; do not require the updated image to have zero findings.

Finch:

```sh
CONTAINER_ENGINE=finch sh labs/forge-codespaces/container-security/scan-image.sh
finch exec atlas-container-security id -u
finch inspect --format 'readOnly={{.HostConfig.ReadonlyRootfs}} capDrop={{json .HostConfig.CapDrop}} securityOpt={{json .HostConfig.SecurityOpt}}' atlas-container-security
curl -fsS http://127.0.0.1:8088/healthz
```

## Cleanup and limitations

Remove only this lab's service, locally built image, and scanner database cache:

```sh
docker compose -f labs/forge-codespaces/container-security/compose.yaml down --remove-orphans
docker image rm atlas-container-security:local
rm -rf labs/forge-codespaces/container-security/.trivy-cache
```

For Finch, use `finch compose -f labs/forge-codespaces/container-security/compose.yaml down --remove-orphans` and `finch image rm atlas-container-security:local`. The Trivy scanner image can remain cached in the selected runtime. This exercise demonstrates one local image scan and local runtime settings; it does not prove publisher trust, build provenance, exploitability, registry policy enforcement, or EKS admission behavior.

## References

- [Trivy image scanning](https://trivy.dev/docs/latest/guide/target/container_image/)
- [Trivy vulnerability scanning](https://trivy.dev/docs/latest/guide/scanner/vulnerability/)
- [Trivy v0.77.0 release](https://github.com/aquasecurity/trivy/releases/tag/v0.77.0)
- [Node.js release schedule](https://github.com/nodejs/Release#release-schedule)
- [Official Node image tags](https://hub.docker.com/_/node)
- [Finch Compose](https://runfinch.com/docs/getting-started/compose/)
