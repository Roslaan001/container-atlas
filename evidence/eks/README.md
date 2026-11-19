# Evidence: EKS

Workloads that reproduce the EKS evidence used across the incidents. They run on the cluster from [`labs/eks-auto-first-deployment`](../../labs/eks-auto-first-deployment/).

```bash
cd labs/eks-auto-first-deployment
aws cloudformation deploy --stack-name atlas-lab-eks --template-file stack.yaml --capabilities CAPABILITY_IAM
aws eks update-kubeconfig --name atlas-lab-eks
kubectl apply -f ../../evidence/eks/manifests.yaml
# read the evidence with kubectl get/describe/logs, then:
kubectl apply -f ../../evidence/eks/nodepool-arm64.yaml   # only for the arm64 scheduling test
./cleanup.sh && ./verify-cleanup.sh
```

**Cost:** the cluster costs about US$0.27 per hour while it exists (see the lab page). Collecting all the evidence took under an hour.

## Results from the last run (EKS 1.37, Auto Mode, eu-west-2, 2026-11-19)

| Workload | Result |
|---|---|
| `report-worker` (64 MiB limit) | `OOMKilled`, exit code 137 |
| `api-ignore-sigterm` / `api-handler` (grace period 10 s) | `kubectl delete pod` took 12.3 s / 2.8 s |
| `payments` (tag doesn't exist) | `ErrImagePull`, then `ImagePullBackOff`; `failed to resolve image … not found` |
| `orders-api-arm64-image` on an amd64 node | exit code 255, `exec /usr/local/bin/python: exec format error` |
| `orders-api-arm64-node` (nodeSelector arm64) | `Pending`: the general-purpose NodePool is amd64-only. With `nodepool-arm64.yaml` applied, a c6g.large launched and the pod ran within 40 s |
| `billing-sync-exits-zero` / `-missing-env` / `-typo` | All `CrashLoopBackOff`; last state exit 0 `Completed`, exit 1 `Error`, exit 128 `StartError` |

## Round 2 (2026-11-19): probes, CPU and Services

```bash
kubectl apply -f ../../evidence/eks/manifests-round2.yaml
kubectl apply -f ../../evidence/eks/client-job.yaml     # after the Services exist
```

| Workload | Result after about 5 minutes |
|---|---|
| `probe-readiness-wrong-path` | Never ready, 0 restarts, not in the Service's endpoints |
| `probe-liveness-wrong-path` | 5 restarts (exit 137) of a healthy app |
| `probe-slow-liveness` (60 s startup) | 5 restarts, never ready |
| `probe-slow-startupprobe` (60 s startup) | Ready, 0 restarts |

The CPU and Service results are in `../cpu-throttling/README.md` and `../networking/README.md`.
