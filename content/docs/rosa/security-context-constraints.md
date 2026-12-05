---
title: Work with Security Context Constraints (SCC) on ROSA
description: Why a container image that runs without issue on Amazon EKS can fail to start on Red Hat OpenShift Service on AWS (ROSA), and how to resolve it by adapting the image or granting an SCC.
sidebar:
  order: 2
  label: Security Context Constraints
atlas:
  type: lesson
  services: [ROSA, EKS]
  status: locally-tested
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-22
  level: intermediate
  environment: local
  tested_with:
    - Red Hat OpenShift Security Context Constraints
    - kubectl 1.37.0
  competencies:
    - rosa.security.scc
    - rosa.diagnose.scc-permissions
  references:
    - title: Managing Security Context Constraints in OpenShift
      url: https://docs.openshift.com/container-platform/4.16/authentication/managing-security-context-constraints.html
    - title: OpenShift Guidelines for Creating Images
      url: https://docs.openshift.com/container-platform/4.16/openshift_images/create-images.html
    - title: What is Red Hat OpenShift Service on AWS?
      url: https://docs.aws.amazon.com/rosa/latest/userguide/what-is-rosa.html
---

When teams migrate container workloads from Amazon EKS to **Red Hat OpenShift Service on AWS (ROSA)**, the most common first error encountered is a Pod refusing to start with an admission webhook rejection or a runtime permission failure:

```text
Error: pods "api-service-58f79fbc94-x79l2" is forbidden: unable to validate against any security context constraint:
[provider "restricted-v2": ... runAsUser: Invalid value: 0: must not be 0]
```

The exact same container image, Helm chart, or Kubernetes manifest runs cleanly on EKS. This is not a bug in the container image or in ROSA; it is the fundamental difference in default security posture between upstream Kubernetes and OpenShift.

---

## 1. Why EKS allows what ROSA refuses

In standard Kubernetes and default Amazon EKS clusters:

- If a Dockerfile omits the `USER` directive, the container runs as **`root` (UID 0)**.
- If a manifest specifies `runAsUser: 1000`, the Pod runs as UID `1000`.
- Pods are permitted to run as root and escalate privileges unless you explicitly configure Kubernetes **Pod Security Standards (PSS)** admission labels on the namespace (`pod-security.kubernetes.io/enforce: restricted`).

In **OpenShift and ROSA**, security constraints are enforced out of the box at cluster creation by **Security Context Constraints (SCC)**.

An SCC is an admission controller plugin that evaluates Pod specifications against a set of security rules before the Pod can be scheduled onto a node. Every namespace in ROSA is automatically assigned an SCC admission policy, defaulting to **`restricted-v2`** (or `restricted` in older OpenShift versions).

### What `restricted-v2` enforces

Under the default `restricted-v2` SCC:

1. **Root execution is blocked:** Containers are strictly forbidden from running as `root` (`runAsUser: MustRunAsRange`).
2. **Fixed UIDs are rejected:** You cannot arbitrary set `runAsUser: 1000` or `1001` in your manifest unless that UID falls within the specific range allocated to your namespace.
3. **Random UID assignment:** OpenShift dynamically generates a unique UID range for every namespace (e.g., UIDs `1000670000` through `1000679999`) stored in the namespace annotation `openshift.io/sa.scc.uid-range`.
4. **Privilege escalation is disabled:** `allowPrivilegeEscalation: false` is enforced.
5. **Linux capabilities are dropped:** All capabilities are dropped by default, allowing only `NET_BIND_SERVICE`.
6. **Host namespaces and host storage are blocked:** No `hostNetwork`, `hostPID`, `hostIPC`, or host path volumes.

---

## 2. Common failure modes on ROSA

### Failure mode 1: Running as root (UID 0)
When an image lacks a non-root `USER` declaration or specifies `runAsUser: 0`:

```text
pods "web-frontend-7c9d9688bc-zkg2s" is forbidden: unable to validate against any security context constraint:
[spec.containers[0].securityContext.runAsUser: Invalid value: 0: must not be 0]
```

### Failure mode 2: Hardcoded non-root UID
When an image specifies `USER 1000` in its Dockerfile or `runAsUser: 1001` in the Deployment manifest:

```text
pods "worker-6b5c7f89d-m4p8x" is forbidden: unable to validate against any security context constraint:
[provider "restricted-v2": spec.containers[0].securityContext.runAsUser: Invalid value: 1001: must be in the ranges: [1000670000, 1000679999]]
```

### Failure mode 3: Filesystem permission denied at runtime
If the image passes admission (because no explicit UID was requested, so OpenShift assigned UID `1000670000`), but the application tries to write to `/var/log`, `/tmp`, or `/app/data` where permissions are owned exclusively by `root:root (0:0)`:

```text
Error: EACCES: permission denied, open '/app/cache/session.db'
```

---

## 3. Solution 1: Fix the image (Recommended)

The recommended production solution is to adapt the Dockerfile to support **arbitrary assigned UIDs**, following Red Hat OpenShift's container guidelines.

Because OpenShift runs containers with an arbitrary UID assigned at launch, but always assigns that UID to **group 0 (`root` group)**, you must make all writable application directories group-owned by GID 0 with read/write group permissions:

### Example: OpenShift-ready Dockerfile

```dockerfile
FROM registry.access.redhat.com/ubi9/nodejs-20-minimal:latest

WORKDIR /opt/app-root/src

COPY package*.json ./
RUN npm ci --only=production

COPY . .

# Grant write permissions to group 0 (root group) for all application files
# In Linux, group 0 has no special privileges, but OpenShift assigns all random UIDs to GID 0
RUN chgrp -R 0 /opt/app-root/src && \
    chmod -R g=u /opt/app-root/src

# Do NOT hardcode a specific non-root user ID
# Use a numeric non-root default for local Docker/EKS testing, but support arbitrary UIDs
USER 1001

EXPOSE 8080
CMD ["node", "server.js"]
```

Key rules for OpenShift compatibility:
- `chgrp -R 0 <directory>`: Sets group ownership to `root` group (GID 0). Note that GID 0 has no root powers in Linux; it is simply a shared group.
- `chmod -R g=u <directory>`: Grants the group the exact same read, write, and execute permissions as the file owner.
- Never write to root-owned directories like `/var/run` or `/etc`. Write scratch files to `/tmp` or dedicated application directories.
- An image built this way runs seamlessly on both **Amazon EKS** (as UID 1001) and **ROSA** (as the namespace's allocated UID).

---

## 4. Solution 2: Grant an SCC via RBAC

When you are deploying off-the-shelf third-party software (such as official MySQL, PostgreSQL, or Elasticsearch container images) that hardcodes a specific UID (e.g., UID `999` for PostgreSQL) and cannot be rebuilt, you must grant an appropriate SCC to the workload's **ServiceAccount**.

### The predefined SCC hierarchy

| SCC Name | Privilege level | Common use case |
|---|---|---|
| `restricted-v2` | Most secure (default) | Standard custom web and API applications |
| `restricted` | Secure (legacy) | OpenShift 3/4 legacy workloads |
| `nonroot` | Medium | Images requiring fixed non-root UIDs (e.g., UID 1000) |
| `anyuid` | Relaxed | Images requiring fixed UIDs or UID 0 (Postgres, Redis) |
| `hostnetwork` | High | Ingress controllers, network diagnostic agents |
| `privileged` | Unrestricted (root + host access) | CSI storage node drivers, cluster monitoring agents |

### Granting `anyuid` to a ServiceAccount

To allow an application to run as its declared UID:

1. Create a dedicated ServiceAccount in your application namespace:
   ```bash
   kubectl create serviceaccount postgres-sa -n database
   ```

2. Grant the `anyuid` SCC to that ServiceAccount using OpenShift CLI (`oc`):
   ```bash
   oc adm policy add-scc-to-user anyuid -z postgres-sa -n database
   ```

3. Configure your Deployment manifest to use the ServiceAccount:
   ```yaml
   apiVersion: apps/v1
   kind: Deployment
   metadata:
     name: postgres
     namespace: database
   spec:
     replicas: 1
     selector:
       matchLabels:
         app: postgres
     template:
       metadata:
         labels:
           app: postgres
       spec:
         serviceAccountName: postgres-sa
         containers:
           - name: postgres
             image: postgres:16-alpine
             ports:
               - containerPort: 5432
   ```

> [!CAUTION]
> Granting `anyuid` or `privileged` bypasses ROSA's default isolation boundary. Only grant relaxed SCCs to dedicated ServiceAccounts in isolated namespaces, never to the `default` ServiceAccount or across entire projects.

---

## 5. Architectural comparison: ROSA vs EKS

| Feature | Amazon EKS | Red Hat OpenShift Service on AWS (ROSA) |
|---|---|---|
| **Default security baseline** | Permissive (runs as root by default) | Enforced (`restricted-v2` SCC by default) |
| **Admission control mechanism** | Kubernetes Pod Security Standards (PSS) | Security Context Constraints (SCC) |
| **Default UID behavior** | Dockerfile `USER` or root (0) | Dynamically allocated random namespace UID |
| **RBAC binding target** | Kubernetes Roles / ClusterRoles | `oc adm policy add-scc-to-user` or RoleBindings |
| **Multi-tenancy isolation** | Soft multi-tenancy by default | Hard multi-tenancy enforced at kernel and admission level |
