---
title: Run Forge labs in Codespaces
description: Run real Docker and Kubernetes incidents in the Container Atlas Codespaces devcontainer.
atlas:
  type: meta
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
---

Forge's **real lab** option runs in your own GitHub Codespace. Docker and Minikube commands run in that Codespace terminal; the Forge website does not execute shell commands or receive terminal credentials.

Open the [Container Atlas repository in Codespaces](https://github.com/codespaces/new?repo=Roslaan001/container-atlas&devcontainer_path=.devcontainer/devcontainer.json). The devcontainer includes Docker, kubectl, Minikube, Helm and the AWS CLI. It uses your Codespaces allowance. Forge itself creates no AWS resources.

If you are not signed in, GitHub will prompt you while opening the Codespace. Forge does not need a separate GitHub sign-in and never receives your GitHub credentials.

The real lab manifests and Compose files are in `labs/forge-codespaces/`:

- **Kubernetes CrashLoopBackOff:** deploy a real Minikube workload with an invalid ConfigMap value, investigate with kubectl, correct the value and verify rollout recovery.
- **Kubernetes network failure investigation:** use an isolated Minikube profile with Calico to distinguish a broken client resolver, a Service selector with no endpoints, a node route blackhole, and an ingress NetworkPolicy. Each failure has a recovery check and explicit cleanup. It does not create AWS resources.
- **Health check failure:** inspect a real Docker health check using the wrong HTTP path, correct it and verify the container becomes healthy. This teaches an ECS health-check failure pattern; it does not create an Amazon ECS service.
- **Resource exhaustion:** run a real Docker worker with a 128 MiB memory limit, observe its OOM restart, raise the limit and verify the bounded burst completes.
- **Kubernetes persistent storage:** diagnose a PVC that requests a missing StorageClass, recover it with Minikube's local `standard` class, then fix a read-only volume mount and verify data survives a pod restart. This is a local hostPath exercise; it does not test EKS or EBS CSI.
- **Container image security:** scan an exported local image archive with Trivy, investigate package findings and runtime identity, then use a maintained Node LTS base and least-privilege controls. The lab supports Docker and Finch; scanner results vary with the advisory database and no AWS resources are created.

Five of these exercises (CrashLoopBackOff, health check failure, resource exhaustion, persistent storage, and container image security) have corresponding entries with start, investigate, fix, verify, and cleanup commands in Forge; the Kubernetes network failure investigation runs directly from `labs/forge-codespaces/networking-troubleshoot/README.md`. Run the cleanup command before stopping the Codespace.

## Simulator history and competency links

The five browser-based Forge scenarios carry a version and reference canonical Container Atlas competency IDs. Completing a simulator attempt stores a bounded summary in this browser with the scenario ID and version, score, completion time, and competency IDs. It does not store the learner's free-text explanation, selected evidence, command history, or terminal output in this history.

Learners may select those summaries in the downloadable portfolio. They are labeled as deterministic simulation results and do not count as independently verified practical competence. Browser storage is local to the current browser profile and can be cleared by the learner. Codespaces real labs remain separate activities and are not recorded as Forge simulator scores.

## Amazon ECS scope

Real Amazon ECS deployments require either your own AWS account (for example, in the [ECS Express Mode](/ecs/express-first-deployment/) or [ECR-to-Fargate](/ecs/ecr-to-fargate-first-service/) labs) or an available hosted sandbox. The Codespaces option uses a clearly labeled local Docker health-check analogue; it does not create an Amazon ECS service.
