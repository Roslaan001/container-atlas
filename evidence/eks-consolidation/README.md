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
   - Scales a 3.2 vCPU filler Deployment to force node expansion and pod spread.
   - Deletes the filler Deployment to trigger node underutilization and Karpenter consolidation.
   - Monitors for pod evictions ("Evicted pod: Underutilized") and probe failures over 10 minutes.
7. Generates a per-phase request summary (`summary.txt`), dumps Kubernetes events (`events.log`), and terminates all AWS resources.

| Detail | Specification |
|---|---|
| Status | **In-VPC rollout and actual Auto Mode consolidation verified in AWS. The ALB target-health check is fixed and passed.** |
| Estimated runtime | ~1 hour 45 minutes |
| Estimated cost | ~US$0.55 (EKS cluster, ALB, Fargate probe task, EC2 nodes) |
| Prerequisites | AWS CLI v2, kubectl, Python 3, EC2 vCPU quota in `eu-west-2` |

## Run results (2026-12-05, `eu-west-2`)

The in-VPC probe made 2,576 requests. Three rollouts without a `preStop` hook had 5 failures across 140 requests (one ALB 502 and four probe timeouts). Three rollouts with a 15-second `preStop` sleep had no failures across 156 requests.

The three 10-minute consolidation windows recorded 1,807 requests with no failures, but the test did **not** cause a node consolidation: both `c6a.large` nodes remained in place, and Kubernetes events reported `Unconsolidatable: Can't replace with a cheaper node`. These windows do not establish whether an actual consolidation would interrupt requests.

The 2026-12-05 target-health result was inconclusive. The gate counted output lines, although AWS CLI can print multiple healthy targets on one line. `reproduce.sh` now counts the filtered target objects. AWS runs on 2026-12-07 and 2026-12-08 passed the corrected gate with at least two healthy targets.

## Follow-up runs (2026-12-07, `eu-west-2`)

A complete run on the EKS 1.37 built-in `general-purpose` pool recorded 1,121 requests: 4 timeouts across the three measured no-hook rollouts, 0 failures across the three `preStop` rollouts, and 0 failures across a 10-minute consolidation window. It did not observe a node being removed. The pool reported `Balanced` and events said `Can't replace with a cheaper node`. The run summary is in [`captures-2026-12-07-balanced/summary.txt`](captures-2026-12-07-balanced/summary.txt).

Because EKS 1.37's built-in pools cannot be modified, the script creates a dedicated `WhenEmptyOrUnderutilized` NodePool and pins the web and filler workloads to it. An initial custom-pool attempt was interrupted; the complete follow-up run is documented below.

## Consolidation verification (2026-12-08, `eu-west-2`)

The focused run passed the corrected target-health gate. Before removing filler, the custom pool had three nodes, including one `c6a.xlarge`. During the 10-minute window Auto Mode removed an empty node, then marked the `c6a.xlarge` as a consolidation candidate, launched one replacement with estimated savings of US$0.09/hour, evicted the serving pod, and removed the larger node. The pool ended with two `c6a.large` nodes. The probe recorded 599 requests in the measured window and one timeout during that replacement; the whole run recorded 810 requests and three timeouts, two before the measured window.

This verifies that a real underutilized-node replacement occurred and that the probe can detect a request interruption. It does not measure the original 28-second event or the EKS 1.37 built-in `Balanced` policy; the experiment used the explicit `WhenEmptyOrUnderutilized` custom pool. Full run captures are in [`captures-2026-12-08/`](captures-2026-12-08/).

All 2026-12-07 and 2026-12-08 AWS stacks were removed. Final checks found no cluster, EC2 instances, load balancers, VPC, or probe resources left behind. The script supports `ROLLOUTS=0` for a faster consolidation-only check and `CLEANUP_ONLY=1` to recover an interrupted run.

Full original captures are in [`captures-2026-12-05/`](captures-2026-12-05/). EKS Auto Mode 1.37 now defaults its built-in pools to `Balanced`, and AWS does not allow modifying those pools; see the [EKS Auto Mode release notes](https://docs.aws.amazon.com/eks/latest/userguide/auto-change.html) and [NodePool configuration guide](https://docs.aws.amazon.com/eks/latest/userguide/create-node-pool.html).
