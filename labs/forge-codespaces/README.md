# Forge real labs in Codespaces

These exercises run real Kubernetes and Docker workloads inside the learner's own GitHub Codespace. The Forge website does not run shell commands or receive Codespaces credentials. Start a Codespace from the repository, then use its integrated terminal. The devcontainer installs Docker, kubectl, Minikube, Helm and AWS CLI.

## Start a Codespace

Open the [Container Atlas repository in Codespaces](https://github.com/codespaces/new?repo=Roslaan001/container-atlas). Wait for the devcontainer to finish creating, then open its terminal.

The Codespaces Kubernetes exercises use a dedicated Minikube profile named `atlas-networking-lab`. The network troubleshooting exercise needs Calico because the default Minikube CNI does not enforce NetworkPolicy objects. Start the isolated profile with Docker in Codespaces:

```sh
minikube -p atlas-networking-lab start --driver=docker --cni=calico --cpus=2 --memory=4096
kubectl config use-context atlas-networking-lab
kubectl config current-context
```

Each scenario below changes only its named namespace or Compose service. Run its reset command when finished. These commands use the learner's Codespaces allowance and do not create AWS resources.

## Kubernetes CrashLoopBackOff

Start the incident:

```sh
kubectl apply -f labs/forge-codespaces/kubernetes-crashloop/incident.yaml
kubectl -n forge-k8s-lab rollout status deployment/api --timeout=90s || true
```

Investigate with `kubectl get pods`, `kubectl describe pod`, `kubectl logs --previous`, and `kubectl get events`. The process rejects the misspelled `APP_MODE` value from the ConfigMap.

Fix and verify:

```sh
kubectl patch configmap api-config -n forge-k8s-lab --type merge -p '{"data":{"APP_MODE":"production"}}'
kubectl rollout restart deployment/api -n forge-k8s-lab
kubectl rollout status deployment/api -n forge-k8s-lab
kubectl get pods -n forge-k8s-lab
kubectl get endpoints -n forge-k8s-lab api
```

Reset:

```sh
kubectl delete namespace forge-k8s-lab --ignore-not-found
```

## Kubernetes network failure investigation

This scenario uses a single nginx Pod and a BusyBox client to practise four independent failure classes: incorrect client DNS, a Service selector with no endpoints, a host route blackhole, and a NetworkPolicy that denies ingress. It runs in the `forge-network-lab` namespace on the dedicated `atlas-networking-lab` Minikube profile. No AWS resources are created. Follow the investigation, fault injection, recovery checks, and cleanup steps in [networking-troubleshoot/README.md](networking-troubleshoot/README.md).

Finch provides container image and container workflows but does not create the Kubernetes cluster for this exercise. In Codespaces use the Minikube Docker driver above; on a local Linux machine, a supported Minikube Podman driver is another option. The scenario has not been validated with Finch as the Kubernetes node provider.

## ECS health-check failure concept, using real Docker

This local exercise uses Docker's real health-check state to demonstrate a wrong health path. It does not create an ECS service.

```sh
docker compose -f labs/forge-codespaces/container-healthcheck/compose.yaml up --build -d
docker compose -f labs/forge-codespaces/container-healthcheck/compose.yaml ps
docker inspect --format '{{json .State.Health}}' forge-healthcheck-api
docker compose -f labs/forge-codespaces/container-healthcheck/compose.yaml logs api
```

The app serves `/healthz`, while the check probes `/health`. Change the check path in `compose.yaml` to `/healthz`, then recreate and verify:

```sh
docker compose -f labs/forge-codespaces/container-healthcheck/compose.yaml up -d --force-recreate
docker inspect --format '{{.State.Health.Status}}' forge-healthcheck-api
docker compose -f labs/forge-codespaces/container-healthcheck/compose.yaml down --remove-orphans
```

## Resource exhaustion

Start a worker with a 128 MiB memory limit. It allocates a bounded 384 MiB burst and Docker restarts it when it exceeds the limit.

```sh
docker compose -f labs/forge-codespaces/resource-exhaustion/compose.yaml up --build -d
docker stats --no-stream forge-memory-worker
docker inspect --format 'restarts={{.RestartCount}} state={{.State.Status}} exit={{.State.ExitCode}} oom={{.State.OOMKilled}}' forge-memory-worker
docker compose -f labs/forge-codespaces/resource-exhaustion/compose.yaml logs --tail=30 worker
```

Raise `mem_limit` in `compose.yaml` from `128m` to `768m`, recreate, and verify the burst completes without an OOM restart:

```sh
docker compose -f labs/forge-codespaces/resource-exhaustion/compose.yaml up -d --force-recreate
docker stats --no-stream forge-memory-worker
docker inspect --format 'restarts={{.RestartCount}} state={{.State.Status}} oom={{.State.OOMKilled}}' forge-memory-worker
docker compose -f labs/forge-codespaces/resource-exhaustion/compose.yaml down --remove-orphans
```

## Kubernetes persistent storage

Use a local Minikube PVC to diagnose a missing StorageClass and a read-only volume mount. Follow the [complete exercise](storage-troubleshooting/README.md) for investigation, recovery, persistence verification, and namespace cleanup. This uses local hostPath storage and creates no AWS resources.

## Container image security

Scan a local image archive, investigate the base image findings, and harden its runtime as a non-root process with a read-only root filesystem. Follow the [complete exercise](container-security/README.md). Docker and Finch are supported; no AWS resources are created.

## Scope

These are real local container and Kubernetes workloads, not an AWS account. Real ECS service deployments require the hosted AWS sandbox; that service is currently returning Cloudflare error 1042 and its checked-in configuration still needs valid account and database IDs.
