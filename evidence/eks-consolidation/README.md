# Evidence: EKS Auto Mode consolidation and in-VPC rollout probe

Script for [`content/docs/incidents/eks-consolidation-timeouts.mdx`](../../content/docs/incidents/eks-consolidation-timeouts.mdx) and in-VPC rollout validation for [`content/docs/practices/handle-sigterm.md`](../../content/docs/practices/handle-sigterm.md).

## Purpose

The original consolidation timeouts incident was observed from a workstation probe across the public internet during a Beanstalk lab run. Because timeouts (HTTP 000) over the internet can stem from local network fluctuations, `reproduce.sh` tests whether EKS Auto Mode consolidation or abrupt container shutdown on `SIGTERM` actually causes errors when measured **strictly from inside the VPC**.

## What `reproduce.sh` does

1. Creates an EKS Auto Mode cluster (`atlas-auto-evidence` from `../eks-auto-mode/stack.yaml`).
2. Deploys a two-replica web application behind an internal Application Load Balancer (`atlas-alb` via IngressClass) and a PodDisruptionBudget.
3. Launches an in-VPC probe: a Fargate task in the same subnet sending 1 request/second with a 5-second timeout, logging each request's timestamp, HTTP status, and duration to CloudWatch Logs (`/container-atlas/atlas-consolidation-probe`).
4. Runs three rolling restarts of the app without a `preStop` hook (app exits immediately on `SIGTERM`).
5. Adds a 15-second `preStop` sleep hook and runs three rolling restarts.
6. Removes the hook and runs three consolidation cycles:
   - Scales a 2 vCPU filler Deployment to force node expansion and pod spread.
   - Deletes the filler Deployment to trigger node underutilization and Karpenter consolidation.
   - Monitors for pod evictions ("Evicted pod: Underutilized") and probe failures over 10 minutes.
7. Generates a per-phase request summary (`summary.txt`), dumps Kubernetes events (`events.log`), and terminates all AWS resources.

| Detail | Specification |
|---|---|
| Status | **Executed 2026-12-05; rollout results captured, but Auto Mode consolidation was not triggered** |
| Estimated runtime | ~1 hour 45 minutes |
| Estimated cost | ~US$0.55 (EKS cluster, ALB, Fargate probe task, EC2 nodes) |
| Prerequisites | AWS CLI v2, kubectl, Python 3, EC2 vCPU quota in `eu-west-2` |

## Run results (2026-12-05, `eu-west-2`)

The in-VPC probe made 2,576 requests. Three rollouts without a `preStop` hook had 5 failures across 140 requests (one ALB 502 and four probe timeouts). Three rollouts with a 15-second `preStop` sleep had no failures across 156 requests.

The three 10-minute consolidation windows recorded 1,807 requests with no failures, but the test did **not** cause a node consolidation: both `c6a.large` nodes remained in place, and Kubernetes events reported `Unconsolidatable: Can't replace with a cheaper node`. These windows do not establish whether an actual consolidation would interrupt requests.

The target-health check did not report both targets healthy within its 10-minute wait. The in-VPC probe subsequently received HTTP 200 responses, so the rollout measurements ran, but the script's target-health confirmation remains unresolved.

Full captures are in [`captures-2026-12-05/`](captures-2026-12-05/). The script deleted the ALB and stack; its final checks found no cluster, instances, load balancers, VPC, or probe resources left behind.
