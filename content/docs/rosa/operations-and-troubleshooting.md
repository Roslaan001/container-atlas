---
title: Day-2 operations and troubleshooting on ROSA
description: Operate and troubleshoot ROSA clusters in production — Cluster Operators, HCP machine pools, upgrades, EBS CSI storage, ingress diagnostics, and escalating to joint AWS and Red Hat SRE support.
sidebar:
  order: 6
  label: Operations & troubleshooting
atlas:
  type: lesson
  services: [ROSA]
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: intermediate
  environment: conceptual
  competencies:
    - rosa.architecture.hcp-vs-classic
    - rosa.diagnose.scc-permissions
  references:
    - title: What is Red Hat OpenShift Service on AWS?
      url: https://docs.aws.amazon.com/rosa/latest/userguide/what-is-rosa.html
    - title: Upgrading ROSA clusters
      url: https://docs.aws.amazon.com/rosa/latest/userguide/upgrading.html
    - title: Troubleshooting ROSA
      url: https://docs.aws.amazon.com/rosa/latest/userguide/troubleshooting.html
  known_limitations:
    - CLI flags and operator names reflect ROSA with hosted control planes (HCP) as reviewed against official ROSA documentation on 2026-12-26; ROSA Classic exposes additional control-plane and infrastructure machine pools.
    - Only basic healthy-cluster checks (`oc get co`, `oc get nodes -o wide`, `oc status`) were observed in `evidence/rosa-hcp/smoke-test-2026-11-26.md`; machine-pool creation/autoscaling, upgrades, EBS CSI triage, Route 503 debugging, and `oc adm must-gather` were reviewed conceptually without live failure injection.
---

Running a ROSA cluster past day one means keeping workloads healthy, scaling worker capacity cleanly, planning upgrades, and knowing which layer owns a failure before you open a support case.

## Start with the four-layer failure boundary

Every ROSA incident sits in one of four layers. Isolating the layer in the first two minutes prevents wasted debugging:

| Layer | Symptoms | First commands to run | Who owns remediation |
|---|---|---|---|
| **Application / Pod** | `CrashLoopBackOff`, `OOMKilled`, `CreateContainerConfigError`, permission denied on startup | `oc describe pod <pod>`, `oc logs <pod> --previous`, `oc get events --sort-by=.lastTimestamp` | You (application / platform team) |
| **OpenShift admission & routing** | Pod rejected at admission (`restricted-v2`), Route returns `503 Application is not available` | `oc get rs`, `oc get route`, `oc describe route <name>`, `oc get endpoints <svc>`, `oc logs -n openshift-ingress deploy/router-default` | You (manifests, SCCs, Routes) |
| **OpenShift platform operators** | `DEGRADED=True` or `AVAILABLE=False` on Cluster Operators, stalled upgrades | `oc get co`, `oc describe co <operator>`, `oc get clusterversion` | Joint AWS / Red Hat SRE (escalate with `must-gather`) |
| **AWS infrastructure & IAM (STS)** | Nodes fail to join, PVCs stuck `Pending`, NLB target health failing, IAM `AccessDenied` | `rosa describe cluster -c <cluster>`, `rosa list machinepools -c <cluster>`, CloudTrail / AWS IAM role trust policies | Shared — you own VPC/subnets/STS roles; AWS/Red Hat own the managed control plane |

## Checking cluster health with `oc`

Before investigating an application outage, confirm the cluster platform itself is healthy:

```bash
# 1. Check Cluster Operators: every row should show AVAILABLE=True, PROGRESSING=False, DEGRADED=False
oc get co

# 2. Check cluster version and any active or stalled upgrade
oc get clusterversion

# 3. Check worker node readiness and kubelet versions
oc get nodes -o wide

# 4. Inspect recent warning events across namespaces
oc get events -A --field-selector type=Warning --sort-by=.lastTimestamp | tail -n 30
```

On **ROSA HCP**, control-plane components run outside your AWS account, so `oc get nodes` lists only your worker nodes. If all workers are `Ready` and all Cluster Operators are healthy, the fault is almost always inside your namespace (application, Service/Route selector, SCC, or network policy).

## Managing worker capacity and machine pools

ROSA manages worker EC2 instances through **machine pools** (called **node pools** on HCP). On ROSA HCP, each machine pool is scoped to a single private subnet/Availability Zone (`--subnet`), so create separate machine pools across subnets/AZs for multi-AZ availability.

```bash
# List machine pools and current vs desired replica counts
rosa list machinepools -c <cluster-name>

# Add a dedicated single-AZ machine pool (repeat in other subnets for multi-AZ)
rosa create machinepool -c <cluster-name> \
  --name workers-app \
  --subnet <private-subnet-id> \
  --instance-type m6i.xlarge \
  --replicas 2

# Enable cluster autoscaling on a machine pool
rosa edit machinepool -c <cluster-name> workers-app \
  --enable-autoscaling \
  --min-replicas 2 \
  --max-replicas 6
```

**Common scheduling pitfall:** If Pods stay `Pending` with `Insufficient cpu` or `Insufficient memory`, check whether autoscaling is enabled on the target machine pool and whether the account's EC2 On-Demand vCPU quota has headroom for new instances.

## Planning upgrades on ROSA HCP

On ROSA HCP, **control-plane upgrades and machine-pool upgrades are decoupled**:

1. **Upgrade the hosted control plane first** (`rosa upgrade cluster -c <cluster-name> --control-plane --version <target-version>`). AWS and Red Hat upgrade the API server, controller manager, and etcd without draining your worker nodes.
2. **Upgrade each machine pool** (`rosa upgrade machinepool <pool-id> -c <cluster-name> --version <target-version>`). OpenShift cordons, drains, and replaces worker nodes according to your PodDisruptionBudgets (PDBs).

Before upgrading across minor versions (y-stream):
- Check for deprecated Kubernetes APIs in your manifests and Helm charts.
- Verify `PodDisruptionBudget` objects don't set `minAvailable: 100%` or `maxUnavailable: 0` on single-replica workloads, which will block node drains.
- Confirm every Cluster Operator is `AVAILABLE=True` and `DEGRADED=False`.

## Persistent storage (EBS CSI) troubleshooting

ROSA uses the **AWS EBS CSI driver** (authenticated via an STS operator role) to provision `gp3` volumes for `PersistentVolumeClaims`.

When a PVC stays `Pending` or a Pod fails to mount a volume:
1. Run `oc describe pvc <pvc-name>` and look for `ProvisioningFailed` events.
2. Confirm the PVC's `storageClassName` exists (`oc get sc`) and check `WaitForFirstConsumer` binding — a PVC using `WaitForFirstConsumer` stays `Pending` until a Pod referencing it is scheduled.
3. Verify the EBS CSI STS operator role in IAM (named `<prefix>-openshift-cluster-csi-drivers-ebs-cloud-credentials`, with `ROSAAmazonEBSCSIDriverOperatorPolicy`) has not had its trust policy or permissions altered.
4. Check `oc get pods -n openshift-cluster-csi-drivers` for worker node plugin DaemonSet restarts (on ROSA HCP, the EBS CSI controller runs in the hosted control plane rather than on your worker nodes).

## Debugging OpenShift Route 503 errors

A `503 Application is not available` response from the OpenShift router means the router received the request, matched a Route, and found **no healthy backend endpoints**:

```bash
# Confirm the Route points to the expected Service and targetPort
oc describe route <route-name> -n <namespace>

# Confirm the Service has ready Pod endpoints
oc get endpoints <service-name> -n <namespace>

# Inspect the Pod readiness probe and logs if endpoints are empty
oc describe pod -l app=<label> -n <namespace>
```

If `oc get endpoints` is empty, either the Service label selector doesn't match the Pod labels, or the Pod's readiness probe is failing.

## Collecting telemetry for AWS / Red Hat SRE support

When a platform Cluster Operator is `DEGRADED` or control-plane behaviour looks wrong, collect a diagnostic bundle (requires `cluster-admin` privileges) before opening a support case:

```bash
# Capture cluster operator states, events, and logs into a local archive directory
oc adm must-gather --dest-dir=./must-gather-output
```

Include in your support ticket:
- Cluster ID (`rosa describe cluster -c <cluster-name>`), AWS Region, and OpenShift version
- Exact timestamps (UTC) of when the issue started and any recent changes (upgrades, VPC/firewall edits, IAM changes)
- Relevant output from `oc get co`, `oc get events`, and the `must-gather` archive
