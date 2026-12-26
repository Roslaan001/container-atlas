---
title: Build container images for ROSA restricted-v2 SCC
description: Adapt Dockerfiles to run under OpenShift's default restricted-v2 Security Context Constraint using arbitrary non-root UIDs, group 0 permissions, and non-privileged ports.
atlas:
  type: practice
  services: [ROSA]
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: intermediate
  environment: conceptual
  competencies:
    - rosa.security.scc
    - rosa.diagnose.scc-permissions
  references:
    - title: Managing security context constraints (OpenShift documentation)
      url: https://docs.redhat.com/en/documentation/red_hat_openshift_service_on_aws/4/html/authentication_and_authorization/managing-pod-security-policies
    - title: Support arbitrary user IDs (OpenShift image creation guidelines)
      url: https://docs.redhat.com/en/documentation/red_hat_openshift_service_on_aws/4/html/images/creating-images
  known_limitations:
    - Reviewed against Red Hat ROSA/OpenShift documentation on 2026-12-26; neither the example Node.js Dockerfile nor the local docker run check has a recorded execution log.
    - The repository's separate ROSA HCP smoke test (evidence/rosa-hcp/smoke-test-2026-11-26.md) validated a BusyBox HTTP server and a root-user pod rejection under restricted-v2, not this Node.js Dockerfile.
    - Local --user 1000670000:0 runs catch common UID and file-permission bugs but do not verify cluster SCC admission, SELinux labeling, persistent volume fsGroup, or project-specific UID ranges.
---

## Why standard images fail on ROSA

On Amazon EKS or local Docker, an image that runs as `root` (UID `0`) or writes to directories owned by a fixed user (such as `USER 1000`) usually starts without complaint.

On ROSA, OpenShift's default **`restricted-v2`** Security Context Constraint (SCC) enforces three rules on every Pod:

1. **No root or out-of-range UID:** Under `MustRunAsRange`, Pods requesting `runAsUser: 0` or any hardcoded `runAsUser` outside the namespace's allocated UID range are rejected at admission.
2. **Arbitrary namespace-allocated UID:** OpenShift assigns a random high UID from the project's allocated range (for example, `1000670000`) and sets the container's primary group to **`0` (root group)**.
3. **No privilege escalation and dropped Linux capabilities:** `restricted-v2` drops `ALL` capabilities by default (so containers cannot bind privileged ports `< 1024` unless `NET_BIND_SERVICE` is explicitly requested) and forbids privilege escalation. Listening on a port `>= 1024` avoids needing any capabilities.

When an image assumes it owns `/var/cache/nginx`, `/app/tmp`, or port `80`, it crashes immediately on ROSA with `Permission denied` or `bind() to 0.0.0.0:80 failed`.

## The Dockerfile pattern

Make every runtime directory writable by **group `0`** (`root` group, which carries no special privileges on Linux when the UID is non-root) and listen on a port `>= 1024`:

```dockerfile
FROM node:22-alpine

WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .

# Grant group 0 the same permissions as the owner only on the writable path
RUN mkdir -p /app/tmp && \
    chgrp -R 0 /app/tmp && \
    chmod -R g=u /app/tmp

# Listen on a non-privileged port (>= 1024)
ENV PORT=8080
EXPOSE 8080

# Declare a non-zero numeric default USER so scanners and admission checks pass;
# OpenShift overrides this UID at runtime while keeping GID 0.
USER 1001

CMD ["node", "server.js"]
```

### Checklist for adapting existing base images

- **Writable runtime paths:** Run `chgrp -R 0 <dir> && chmod -R g=u <dir>` on every directory the process writes to (cache, PID files, logs, temp directories). Better yet, mount an `emptyDir` volume at `/tmp` or `/var/cache` and keep the root filesystem read-only (`readOnlyRootFilesystem: true`).
- **Non-privileged port:** Change web servers (Nginx, Apache, Envoy, Node, Python) from port `80`/`443` to `8080`/`8443` and let the OpenShift `Route` terminate external HTTPS on `443`.
- **Numeric `USER` directive:** Set a numeric `USER` (for example `USER 1001`, not `USER appuser`) so Kubernetes `runAsNonRoot: true` checks can verify the UID without parsing `/etc/passwd`.
- **Never hardcode `runAsUser` in Pod specs:** Leave `securityContext.runAsUser` unset in your Deployment manifest so OpenShift can inject the namespace's allocated UID cleanly.

## Verify locally before pushing to ROSA

You do not need a live ROSA cluster to catch SCC UID bugs. Simulate OpenShift's runtime identity locally with Docker or Podman by passing a random high UID paired with GID `0` and dropping all capabilities:

```bash
docker build -t my-app:scc-test .

docker run --rm \
  --user 1000670000:0 \
  --cap-drop=ALL \
  --security-opt=no-new-privileges \
  --read-only \
  --tmpfs /tmp \
  --tmpfs /app/tmp \
  -p 127.0.0.1:8080:8080 \
  my-app:scc-test
```

With `--read-only`, every writable directory such as `/app/tmp` needs a writable `tmpfs` (or `emptyDir` volume in Kubernetes). If you want to verify the Dockerfile's image-layer group-`0` permissions on `/app/tmp` without a writable mount, omit `--read-only` and `--tmpfs /app/tmp` for that check.

If the container starts cleanly, passes its HTTP health check on port `8080`, and writes no permission errors under `--user 1000670000:0`, the local check has covered common UID and file-permission issues. It does not prove that the image passes SCC admission or works with every ROSA cluster's namespace allocation, storage, and security settings. Verify the built image in the target project and inspect the admitted SCC and runtime identity.

## Anti-pattern to avoid

Do **not** grant `anyuid` or `privileged` SCC to a ServiceAccount just to silence a file permission error on an application image. Weakening SCC widens the blast radius of a container compromise across the worker node. Fix the image permissions and port instead, and reserve elevated SCCs strictly for infrastructure agents that genuinely require host access.

## Related reading

- [Security Context Constraints](/rosa/security-context-constraints/)
- [Incident: ROSA SCC UID rejection](/incidents/rosa-scc-uid-rejection/)
- [Run containers as non-root](/security/non-root/)
