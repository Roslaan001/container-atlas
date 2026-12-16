---
title: Run Forge labs in Codespaces
description: Run real Docker and Kubernetes incidents in the Container Atlas Codespaces devcontainer.
atlas:
  type: meta
  status: draft
  last_reviewed: 2026-12-16
---

Forge's **real lab** option runs in your own GitHub Codespace. Docker and Minikube commands run in that Codespace terminal; the Forge website does not execute shell commands or receive terminal credentials.

Open the [Container Atlas repository in Codespaces](https://github.com/codespaces/new?repo=Roslaan001/container-atlas&devcontainer_path=.devcontainer/devcontainer.json). The devcontainer includes Docker, kubectl, Minikube, Helm and the AWS CLI. It uses your Codespaces allowance. Forge itself creates no AWS resources.

If you are not signed in, GitHub will prompt you while opening the Codespace. Forge does not need a separate GitHub sign-in and never receives your GitHub credentials.

The real lab manifests and Compose files are in `labs/forge-codespaces/`:

- **Kubernetes CrashLoopBackOff:** deploy a real Minikube workload with an invalid ConfigMap value, investigate with kubectl, correct the value and verify rollout recovery.
- **Kubernetes network failure investigation:** use an isolated Minikube profile with Calico to distinguish a broken client resolver, a Service selector with no endpoints, a node route blackhole, and an ingress NetworkPolicy. Each failure has a recovery check and explicit cleanup. It does not create AWS resources. A local Linux host that exhausts its inotify allowance can prevent Minikube or Calico from starting; this is a host resource limit, not a lab design requirement. The lab README explains how to check it, and Codespaces avoids dependence on the workstation kernel.
- **Health check failure:** inspect a real Docker health check using the wrong HTTP path, correct it and verify the container becomes healthy. This teaches an ECS health-check failure pattern; it does not create an Amazon ECS service.
- **Resource exhaustion:** run a real Docker worker with a 128 MiB memory limit, observe its OOM restart, raise the limit and verify the bounded burst completes.
- **Kubernetes persistent storage:** diagnose a PVC that requests a missing StorageClass, recover it with Minikube's local `standard` class, then fix a read-only volume mount and verify data survives a pod restart. This is a local hostPath exercise; it does not test EKS or EBS CSI.
- **Container image security:** scan an exported local image archive with Trivy, investigate package findings and runtime identity, then use a maintained Node LTS base and least-privilege controls. The lab supports Docker and Finch; scanner results vary with the advisory database and no AWS resources are created.

Each exercise lists start, investigate, fix, verify and cleanup commands in Forge. Run the cleanup command before stopping the Codespace.

## Amazon ECS scope

Real ECS deployments require the hosted AWS sandbox. That service is currently returning Cloudflare error 1042; its checked-in configuration also needs valid account and database IDs. Until it is restored, Forge's ECS scenario remains available in the browser simulator, and the Codespaces option uses a clearly labeled local Docker health-check analogue.
