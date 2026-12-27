---
title: Diagnose local DNS, HTTP and TLS failures
description: Use a disposable container service to separate name resolution, TCP connection, HTTP response, certificate trust and hostname verification evidence.
sidebar:
  order: 25
atlas:
  type: practice
  status: locally-tested
  reviewed_by: [Roslaan001]
  verified_by: [Roslaan001]
  last_reviewed: 2026-12-27
  level: beginner
  environment: local
  tested_with:
    - Podman 6.2.1 on Fedora Linux 45 x86_64 with node:22.24.0-alpine3.25
    - OpenSSL 4.0.4 and curl 8.21.0
  execution_evidence:
    - path: evidence/dns-http-tls-diagnostics/2026-12-27.md
      date: 2026-12-27
  competencies:
    - foundations.networking.model
    - foundations.networking.ip-subnets
    - foundations.networking.dns-http-tls
    - docker.networking.connect
  references:
    - title: curl, Troubleshooting
      url: https://curl.se/docs/faq.html
    - title: curl, SSL CA Certificates
      url: https://curl.se/docs/sslcerts.html
    - title: Docker, Port publishing and mapping
      url: https://docs.docker.com/engine/network/port-publishing/
  known_limitations:
    - The TLS certificate is generated for this local exercise only. It is not a production certificate authority or a recommendation to disable certificate verification.
    - The reserved .invalid name is used for a deliberate resolution failure; local resolver, proxy, and hosts-file behavior can change the exact error text.
    - The exercise exposes two host ports on loopback and tests one local container. It does not test VPC routing, Kubernetes Service networking, public DNS, a load balancer, or AWS TLS configuration.
    - Verified locally with rootless Podman 6.2.1 on Fedora Linux 45 x86_64 on 2026-12-27 (evidence/dns-http-tls-diagnostics/2026-12-27.md) using --userns=keep-id and SELinux bind relabeling. On the same host, Finch with nerdctl 2.0.3 panicked in its OCI port-mapping hook when publishing loopback ports; Finch and Docker runs are not separately recorded.
    - Local command output is learner-maintained and self-assessed. It does not independently verify a competency.
  assessment:
    mode: practical
    objective: Separate DNS resolution, TCP connection, HTTP status, TLS certificate trust, and hostname verification using client evidence.
    task: |
      Run the local fixture, investigate successful and failing requests, classify each failure at the correct layer, and write a short report that distinguishes observed evidence from assumptions.
    acceptance_criteria:
      - Record the runtime and client versions and identify the loopback-only host ports.
      - Distinguish a name-resolution failure from a TCP connection failure using the command and error output.
      - Explain why an HTTP 404 proves that DNS, connection, and HTTP exchange succeeded even though the requested resource was not found.
      - Demonstrate that the local TLS endpoint fails default trust, succeeds only when the generated certificate is explicitly trusted, and rejects a hostname mismatch.
      - Explain why bypassing certificate verification is not a valid remediation.
      - Verify the fixture remains non-root with dropped capabilities and clean up only its project resources.
    evidence: explanation
    evaluation: self-assessed
---

## Scenario

A developer reports that a service URL is "down." The service process may still be running, and the phrase does not identify whether the failure occurred in name resolution, transport, HTTP handling, or TLS verification. Use the disposable fixture to collect evidence for each boundary instead of treating every failed `curl` command as a network problem.

The lab uses Docker or Finch on your own Linux host or Codespace. It runs one container from the official Node image and mounts the exercise files read-only. Both published ports bind to `127.0.0.1`. It creates no AWS resources and costs **US$0 in AWS**.

## Prerequisites and setup

- Install and start Docker or Finch, plus `curl` and OpenSSL on the host. This exercise uses the container runtime directly and does not require Compose or a local image build.
- Review the [Linux networking model](/foundations/networking-model/) and [Docker networking and service discovery](/docker/networking-and-service-discovery/).
- Change to `labs/dns-http-tls/` in the repository. Check that ports `18080` and `18443` are available before starting.

Generate a short-lived self-signed certificate whose Subject Alternative Name is `localhost`:

~~~console
$ mkdir -p certs
$ openssl req -x509 -newkey rsa:2048 -nodes -days 2 \
    -keyout certs/server.key -out certs/server.crt \
    -subj '/CN=localhost' -addext 'subjectAltName=DNS:localhost'
$ chmod 600 certs/server.key
~~~

Run the fixture as your non-root host user so its numeric UID and GID match the owner of the mode-600 private key. Confirm `id -u` is not `0`; do not weaken the key permissions to make it readable by every container user.

Run the official Node image with the lab files mounted read-only. This needs no image build. For Docker, replace `finch` with `docker` in these commands. For rootless Podman (especially on SELinux hosts such as Fedora), use `podman` with `--userns=keep-id` and append `,relabel=private` to the bind `--mount` so the container user matches your host UID and can read the mode-600 key:

~~~console
$ finch run --detach --name atlas-dns-http-tls \
    --publish 127.0.0.1:18080:8080 --publish 127.0.0.1:18443:8443 \
    --mount "type=bind,source=$(pwd),target=/app,readonly" \
    --workdir /app --user "$(id -u):$(id -g)" --read-only \
    --tmpfs /tmp:rw,nosuid,nodev,noexec,size=16m,mode=1777 \
    --cap-drop ALL --security-opt no-new-privileges \
    node:22.24.0-alpine3.25 node /app/server.mjs
$ finch ps
~~~

Record the exact runtime and version. If the runtime cannot build or run the fixture with its declared controls, stop and record that limitation. Do not remove security settings to make the exercise pass.

## Investigation

### 1. Successful HTTP and name resolution

~~~console
$ getent ahosts localhost
$ curl --noproxy '*' --ipv4 --verbose http://localhost:18080/healthz
~~~

Record the resolved address, connection target, HTTP status and response. Name resolution returns candidate addresses. A successful HTTP response also establishes that a TCP connection and HTTP exchange completed for this request.

### 2. Name-resolution failure

~~~console
$ curl --noproxy '*' --verbose --connect-timeout 3 http://atlas-no-such-host.invalid:18080/healthz
~~~

Capture the resolver error without adding a hosts-file entry or overriding DNS. The `.invalid` suffix is reserved for names that should not resolve, but local resolver configuration may change the displayed message. State what the error actually proves.

### 3. TCP connection failure

~~~console
$ curl --noproxy '*' --verbose --connect-timeout 3 http://127.0.0.1:19999/healthz
~~~

This uses an intentionally unused loopback port. Check whether it is unused on your host before running the command. Distinguish refusal from a timeout and say what each observation can establish about the path.

### 4. HTTP status failure

~~~console
$ curl --noproxy '*' --verbose http://127.0.0.1:18080/not-present
~~~

The fixture returns HTTP 404 for this path. Explain why this is different from DNS failure, connection refusal, and an HTTP 5xx response. Keep the status line and body as observed evidence.

### 5. TLS trust and hostname verification

First use the default trust store:

~~~console
$ curl --noproxy '*' --ipv4 --verbose https://localhost:18443/healthz
~~~

The local endpoint uses a self-signed certificate, so default trust should fail. Then explicitly trust this generated certificate for the one request:

~~~console
$ curl --noproxy '*' --ipv4 --cacert certs/server.crt --verbose https://localhost:18443/healthz
~~~

Finally, keep the same trust file but use an IP URL:

~~~console
$ curl --noproxy '*' --cacert certs/server.crt --verbose https://127.0.0.1:18443/healthz
~~~

The certificate names `localhost`, not `127.0.0.1`. Describe the chain-trust and hostname checks separately. Do not use `--insecure` as a fix, and do not add this generated certificate to the machine-wide trust store.

## Evidence report

For each request, keep the exact URL, client exit status, relevant error or response, and a one-sentence interpretation. Use this table:

| Check | Layer under investigation | Observation | What it establishes | What remains unknown |
|---|---|---|---|---|
| HTTP health request | DNS, TCP, HTTP |  |  |  |
| `.invalid` name | DNS |  |  |  |
| unused loopback port | TCP |  |  |  |
| missing HTTP path | HTTP |  |  |  |
| default TLS request | certificate trust |  |  |  |
| trusted certificate at `localhost` | TLS trust and name |  |  |  |
| trusted certificate at `127.0.0.1` | hostname verification |  |  |  |

Record which checks were observed and which were inferred. A failure message is evidence about the client request, not proof that every other layer is healthy for all traffic.

## Security and cleanup

The fixture runs as your non-root host user (`--user "$(id -u):$(id -g)"`), drops all Linux capabilities, enables `no-new-privileges`, uses a read-only root filesystem, and publishes only loopback ports. Inspect the running container to confirm these runtime settings (the upstream base image itself defaults to root). Do not mount credentials or private host paths.

Stop and remove only the resources for this project:

~~~console
$ finch rm --force atlas-dns-http-tls
$ finch ps --all
~~~

This practice uses the upstream Node image and does not build a project image. Keep that base image unless you have checked that no other local project uses it. Remove the locally generated certificate files yourself after stopping the lab:

~~~console
$ rm -f certs/server.key certs/server.crt
$ rmdir certs 2>/dev/null || true
~~~

For Docker, replace `finch` with `docker`. Do not run a global prune command.

## Self-assessment

This exercise is self-assessed. Container Atlas does not receive the output and does not mark the related competencies as independently demonstrated. Local observations do not verify a load balancer, service mesh, Kubernetes CNI, AWS DNS, or production certificate configuration.
