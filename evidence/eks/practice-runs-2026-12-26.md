# EKS probe and resource-limit practice run

## Environment

- Date: 2026-12-26
- Region: `eu-west-2`
- Cluster: `atlas-auto-evidence`, EKS Auto Mode, Kubernetes `1.37.3`
- Worker: one `c6a.large` Auto Mode node in `eu-west-2a`
- Setup: `evidence/eks-auto-mode/stack.yaml`; isolated kubeconfig under `/tmp`
- Test manifests: `evidence/eks/manifests-round2.yaml` and the three bounded Pod cases in `content/docs/practices/eks-requests-limits.md`

## Probe results

Observed after about five minutes:

| Workload | Result |
|---|---|
| `probe-control` | Ready, 0 restarts |
| `probe-readiness-wrong-path` | Not Ready, 0 restarts; the selected Service had no endpoints |
| `probe-liveness-wrong-path` | 5 restarts; `CrashLoopBackOff` at the observation point |
| `probe-slow-liveness` | 5 restarts; `CrashLoopBackOff` at the observation point |
| `probe-slow-startupprobe` | Ready, 0 restarts after its 60-second startup delay |

The readiness failure did not restart the healthy process. The wrong liveness path restarted a process that could otherwise serve. The startup probe allowed the slow process to become ready before liveness checks took effect.

## Requests, limits and memory

The 20-second Python CPU workload used the same image and request (`100m`) in both Pods. The limited Pod had a `200m` CPU limit; the comparison Pod had no CPU limit.

| Case | `cpu.max` | Operations | Periods | Throttled periods |
|---|---:|---:|---:|---:|
| 200m limit | `20000 100000` | 25,531,644 | 200 | 179 |
| No CPU limit | `max 100000` | 128,108,508 | 0 | 0 |

A separate Pod requested `64Mi`, had a `128Mi` memory limit, and attempted a `256Mi` allocation. It reached phase `Failed`; the container reason was `OOMKilled`, exit code `137`.

This was one bounded synthetic run on one node. It shows the expected cgroup throttling and memory-limit behavior in this environment; it does not establish production sizing or a general throughput ratio.

## Cleanup

Deleted the `evidence2` and `atlas-resource-practice` namespaces. Deleted CloudFormation stack `atlas-auto-evidence`, which removed the EKS cluster, VPC and IAM roles. Follow-up checks found no EKS clusters, matching running Auto Mode instances, or VPCs tagged `lab=eks-auto-mode`. The temporary kubeconfig was removed; the normal kubeconfig was not changed.
