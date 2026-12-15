# Forge real labs in Codespaces

These exercises run real Kubernetes and Docker workloads inside the learner's own GitHub Codespace. The Forge website does not run shell commands or receive Codespaces credentials. Start a Codespace from the repository, then use its integrated terminal. The devcontainer installs Docker, kubectl, Minikube, Helm and AWS CLI.

## Start a Codespace

Open the [Container Atlas repository in Codespaces](https://github.com/codespaces/new?repo=Roslaan001/container-atlas). Wait for the devcontainer to finish creating, then open its terminal.

For the Kubernetes scenario, start Minikube once:

```sh
minikube start --driver=docker --cpus=2 --memory=2048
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

## Scope

These are real local container and Kubernetes workloads, not an AWS account. Real ECS service deployments require the hosted AWS sandbox; that service is currently returning Cloudflare error 1042 and its checked-in configuration still needs valid account and database IDs.
