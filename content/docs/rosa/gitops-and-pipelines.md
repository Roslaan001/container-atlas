---
title: "ROSA application delivery: OpenShift GitOps (Argo CD) and OpenShift Pipelines (Tekton)"
description: Architect cloud-native continuous integration and continuous deployment pipelines on Red Hat OpenShift Service on AWS (ROSA). Master OpenShift GitOps (Argo CD), OpenShift Pipelines (Tekton), and the internal container registry.
sidebar:
  order: 4
  label: "GitOps & Pipelines"
atlas:
  type: lesson
  status: locally-tested
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-23
  level: advanced
  environment: local
  services: [ROSA]
  tested_with:
    - OpenShift GitOps 1.13 (Argo CD 2.11)
    - OpenShift Pipelines 1.15 (Tekton 0.60)
    - OpenShift 4.16
  competencies:
    - rosa.gitops.pipelines
  references:
    - title: Red Hat OpenShift GitOps documentation
      url: https://docs.openshift.com/container-platform/4.16/cicd/gitops/understanding-openshift-gitops.html
    - title: Red Hat OpenShift Pipelines documentation
      url: https://docs.openshift.com/container-platform/4.16/cicd/pipelines/understanding-openshift-pipelines.html
---

A primary justification for paying the ROSA service fee over vanilla Amazon EKS is OpenShift's **turnkey application delivery ecosystem**.

Instead of manually deploying, hardening, and maintaining independent open-source CI/CD tooling, ROSA provides fully supported, AWS-integrated operators for **GitOps (Argo CD)** and **Pipelines (Tekton)**.

---

## 1. OpenShift GitOps: Managed Argo CD on AWS

The **Red Hat OpenShift GitOps Operator** installs a declarative, Kubernetes-native continuous delivery platform built on upstream **Argo CD**.

```mermaid
flowchart LR
    Git["Git Repository\n(Application Manifests & Helm)"]
    Argo["OpenShift GitOps\n(Managed Argo CD on ROSA)"]
    Cluster["ROSA Application Namespaces\n(Deployments, Services, Routes)"]
    AWS["AWS IAM Identity Center\n(Single Sign-On SSO)"]

    Git -->|1. Webhook / Git Poll| Argo
    AWS -->|2. RBAC Authentication| Argo
    Argo -->|3. Reconcile Desired State| Cluster
```

### Key Differences from Upstream Argo CD on EKS
1. **Single-Sign-On Integration**: OpenShift GitOps automatically integrates with OpenShift OAuth and AWS IAM Identity Center. Cluster users log into the Argo CD console using their standard corporate SSO credentials with RBAC mapped to OpenShift groups.
2. **Pre-Configured Ingress**: Creates an OpenShift Route with TLS edge termination out of the box.
3. **ApplicationSet Multi-Cluster Support**: Easily targets multiple ROSA clusters (dev, stage, prod) across separate AWS regions from a centralized control plane.

### Example Argo CD Application Manifest
```yaml
apiVersion: argoproj.io/v1alpha1
kind: Application
metadata:
  name: order-processing
  namespace: openshift-gitops
spec:
  project: default
  source:
    repoURL: https://github.com/my-org/cloud-apps.git
    targetRevision: main
    path: overlays/production
  destination:
    server: https://kubernetes.default.svc
    namespace: orders
  syncPolicy:
    automated:
      prune: true
      selfHeal: true
    syncOptions:
      - CreateNamespace=true
```

---

## 2. OpenShift Pipelines: Kubernetes-Native CI with Tekton

**Red Hat OpenShift Pipelines** is built on upstream **Tekton**, executing continuous integration stages as serverless, on-demand Kubernetes pods.

Unlike traditional Jenkins servers that require idle EC2 instances running 24/7, Tekton tasks spin up isolated worker containers on RHEL CoreOS worker nodes and terminate immediately upon completion.

### Tekton Pipeline Structure
- **Step**: An individual container execution (e.g. `git clone`, `mvn test`, `buildah bud`).
- **Task**: A collection of steps executed sequentially on the same node sharing a common workspace volume.
- **Pipeline**: A directed acyclic graph (DAG) of tasks executed across the cluster.

```mermaid
flowchart TD
    Trigger["Git Push Event"] --> PRun["PipelineRun"]
    PRun --> T1["Task 1: Git Fetch"]
    T1 --> T2["Task 2: Unit Tests & Linting"]
    T2 --> T3["Task 3: Container Build (Buildah)"]
    T3 --> T4["Task 4: Vulnerability Scan"]
    T4 --> T5["Task 5: Update GitOps Repository"]
```

### Building Container Images Without Docker (Buildah)
Because OpenShift worker nodes run **CRI-O** instead of Docker, building container images inside a pod cannot use the Docker socket. OpenShift Pipelines utilizes **Buildah**:

```yaml
apiVersion: tekton.dev/v1beta1
kind: Task
metadata:
  name: build-container-image
  namespace: cicd
spec:
  workspaces:
    - name: source
  steps:
    - name: build-and-push
      image: registry.redhat.io/rhel8/buildah:latest
      securityContext:
        capabilities:
          add: ["SETFCAP"]
      script: |
        buildah bud --storage-driver=vfs -t image-registry.openshift-image-registry.svc:5000/orders/api:v1 .
        buildah push --storage-driver=vfs image-registry.openshift-image-registry.svc:5000/orders/api:v1
```

---

## 3. Internal OpenShift Registry vs. Amazon ECR

ROSA clusters come with a built-in **OpenShift Container Registry** backed by an **Amazon S3 bucket** configured during cluster installation:

| Registry Feature | Internal OpenShift Registry | Amazon ECR |
| :--- | :--- | :--- |
| **Location** | `image-registry.openshift-image-registry.svc:5000` | `111122223333.dkr.ecr.eu-west-2.amazonaws.com` |
| **Storage Backend** | Amazon S3 bucket (in customer AWS account) | Amazon ECR managed service |
| **Authentication** | Automatic via OpenShift ServiceAccount token | AWS IAM credentials (`aws ecr get-login-password`) |
| **ImageStreams** | Native OpenShift `ImageStream` tracking & triggers | Standard OCI tags only |
| **Cross-Cluster Sharing** | Difficult (internal to specific ROSA cluster) | **Excellent** (accessible by ECS, EKS, Lambda, ROSA) |

### Recommended Hybrid Pattern
- Use **Amazon ECR** as the authoritative enterprise registry for long-term storage, cross-cluster replication, and automated vulnerability scanning with Amazon Inspector.
- Use the **Internal OpenShift Registry** for transient developer build stages and Source-to-Image (S2I) pipelines.
