---
title: Set CPU requests and limits deliberately on EKS
description: AWS's EKS guidance on sizing requests and limits, and what a CPU limit actually does to your application's speed.
atlas:
  type: practice
  services: [EKS]
  status: aws-verified
  reviewed_by: [Roslaan001]
  verified_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: intermediate
  environment: aws
  aws_region: eu-west-2
  tested_with:
    - Amazon EKS 1.37.3 with EKS Auto Mode, c6a.large node
  execution_evidence:
    - path: evidence/eks/practice-runs-2026-12-26.md
      date: 2026-12-26
  competencies:
    - foundations.resources.memory-limits
    - foundations.resources.cpu-throttling
    - eks.resources.requests-limits
  references:
    - title: Compute and Autoscaling (Amazon EKS Best Practices Guide, cost optimization)
      url: https://docs.aws.amazon.com/eks/latest/best-practices/cost-opt-compute.html
    - title: Kubernetes, resource management for pods and containers
      url: https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/
  known_limitations:
    - The evidence table cites measurements from the AWS-verified CPU limits lesson captured on 2026-11-20 (three runs, one pod at a time on a c6a.large node in eu-west-2).
    - The 2026-12-26 EKS Auto Mode run used one c6a.large node and one bounded CPU comparison plus a 128Mi memory-limit case. It is a single synthetic run, not production sizing evidence; results and cleanup are recorded in evidence/eks/practice-runs-2026-12-26.md.
  assessment:
    mode: practical
    objective: Set EKS workload requests and limits from observed behavior, then distinguish CPU throttling from memory-limit termination.
    task: |
      In a dedicated non-production EKS namespace, compare a CPU-bound Pod with a 200m CPU limit to an otherwise identical Pod without that limit. Inspect its cgroup quota and throttling counters while it runs. Then run a separate Pod with a 128Mi memory limit that deliberately allocates more than the limit. Use Pod status, events and logs to identify the termination. Compare scheduling requests with actual use and propose a justified resource setting.
    acceptance_criteria:
      - Record the cluster context, Kubernetes version, node type, Pod requests and limits, and the exact workload used.
      - Show the CPU quota and before-and-after throttling counters where the runtime exposes them; label unavailable signals.
      - Show the memory-limited Pod's reason, exit status, events and logs, and distinguish it from an application exit.
      - Explain how requests affected scheduling and how each limit affected runtime behavior.
      - Recommend a change using observed data and state why one short synthetic run cannot establish production sizing.
      - Delete only the exercise namespace and confirm the Pods and any exercise-created workload resources are gone.
    evidence: command-output
    evaluation: self-assessed
---

## AWS guidance

From [Compute and Autoscaling](https://docs.aws.amazon.com/eks/latest/best-practices/cost-opt-compute.html) in the Amazon EKS Best Practices Guide:

- **Requests should align with actual utilisation.** Requests that are too high leave unused capacity, which is a large factor in total cluster cost.
- **Every container in a pod**, including sidecars, should have its own requests and limits, so that the pod's totals are accurate.
- Find the point where your application's performance degrades (its saturation point) and adjust requests and limits accordingly. Tools such as Goldilocks, KRR and Kubecost estimate requests and limits; the Vertical Pod Autoscaler can adjust them.

## Evidence

From the [CPU limits lesson](/foundations/cpu-limits/): the same half-second of CPU work, one pod at a time on a 2-vCPU node.

| CPU limit | Wall time | Periods throttled |
|---|---|---|
| 1 | 0.51 s | none |
| 500m | 1.0 s | every period |
| 250m | 2.0–2.1 s | most periods |

The CPU used was the same every time. A limit doesn't make work cheaper; it makes it **wait**, and that shows up as latency, not errors. Every pod reported 2 CPUs (`nproc`), whatever its limit, so runtimes that size thread pools from the CPU count will start more threads than the limit allows.

## AWS run (2026-12-26)

On EKS 1.37.3 with a `c6a.large` Auto Mode node, the 20-second CPU workload ran with a `200m` limit and without a CPU limit, keeping its `100m` request and memory settings the same. The limited container reported `cpu.max=20000 100000` and 179 throttled periods out of 200; the no-limit container reported `cpu.max=max 100000` and no throttled periods. A separate container attempting to allocate 256 MiB under a 128 MiB limit was `OOMKilled` with exit code 137. This confirms the expected mechanisms for this short run only. The [run record](https://github.com/Roslaan001/container-atlas/blob/main/evidence/eks/practice-runs-2026-12-26.md) includes the counts and cleanup verification.

## How to apply

1. Set **requests** from measured usage under realistic load. They drive scheduling and node costs.
2. Decide **limits** deliberately. A CPU limit protects neighbours but throttles bursts. Some teams set none and rely on requests; if you set one, leave headroom above the request.
3. Configure **concurrency** (worker processes, thread pools, `GOMAXPROCS`) from the limit, not from what the runtime detects.
4. Watch **throttling**, not just utilisation.

## How to check

```bash
# Requests and limits per container
kubectl get pods -n <ns> -o custom-columns='POD:.metadata.name,CPU_REQ:.spec.containers[*].resources.requests.cpu,CPU_LIM:.spec.containers[*].resources.limits.cpu,MEM_REQ:.spec.containers[*].resources.requests.memory,MEM_LIM:.spec.containers[*].resources.limits.memory'
# Throttling, from inside a container
kubectl exec <pod> -- cat /sys/fs/cgroup/cpu.stat
```

A high `nr_throttled / nr_periods` ratio under normal load means the limit is too low for how the application uses CPU.

## Reproduce CPU and memory behavior

Use a dedicated non-production cluster. The commands create only a namespace and
three short-lived Pods: one CPU-limited, one without a CPU limit, and one for
the memory case. On EKS Auto Mode, scheduling these Pods can cause a
billable node to be provisioned if no suitable capacity exists. Check the
cluster context first, keep the CPU test to one Pod at a time, and remove the
namespace when finished. This practice does not create an AWS cluster.

```bash
kubectl config current-context
kubectl version
kubectl create namespace atlas-resource-practice
```

First run a bounded CPU workload with a request and limit:

```bash
kubectl -n atlas-resource-practice apply -f - <<'YAML'
apiVersion: v1
kind: Pod
metadata:
  name: cpu-limited
spec:
  restartPolicy: Never
  containers:
    - name: worker
      image: python:3.13-alpine
      command:
        - python
        - -c
        - |
          import time
          from pathlib import Path
          stat_path = Path('/sys/fs/cgroup/cpu.stat')
          cpu_max = Path('/sys/fs/cgroup/cpu.max').read_text().strip()
          def read_stat():
              return {key: int(value) for key, value in (line.split() for line in stat_path.read_text().splitlines())}
          before = read_stat()
          end = time.monotonic() + 20
          operations = 0
          while time.monotonic() < end:
              operations += 1
          after = read_stat()
          print(f'cpu.max={cpu_max}')
          print(f'operations={operations}')
          print(f'nr_periods_delta={after.get("nr_periods", 0) - before.get("nr_periods", 0)}')
          print(f'nr_throttled_delta={after.get("nr_throttled", 0) - before.get("nr_throttled", 0)}')
      resources:
        requests:
          cpu: 100m
          memory: 64Mi
        limits:
          cpu: 200m
          memory: 128Mi
YAML
kubectl -n atlas-resource-practice wait --for=condition=Ready pod/cpu-limited --timeout=120s
kubectl -n atlas-resource-practice wait --for=jsonpath='{.status.phase}'=Succeeded pod/cpu-limited --timeout=120s
kubectl -n atlas-resource-practice logs cpu-limited
```

The container prints its cgroup quota, operation count and throttling-counter
deltas to its logs before exiting. To inspect the live cgroup files as well,
run these from a second terminal while the Pod is still `Running`:

```bash
kubectl -n atlas-resource-practice exec cpu-limited -- cat /sys/fs/cgroup/cpu.max
kubectl -n atlas-resource-practice exec cpu-limited -- cat /sys/fs/cgroup/cpu.stat
```

Repeat the same workload without a CPU limit, keeping the request, memory
settings, image and duration unchanged. Compare `operations` and the
`nr_throttled_delta` values from the two Pod logs. The in-container command uses
cgroup v2 paths; adapt it to the runtime's cgroup v1 paths if needed and label
the counters. `kubectl top` requires a working Metrics API and is not a
substitute for kernel throttling counters.

```bash
kubectl -n atlas-resource-practice apply -f - <<'YAML'
apiVersion: v1
kind: Pod
metadata:
  name: cpu-unlimited
spec:
  restartPolicy: Never
  containers:
    - name: worker
      image: python:3.13-alpine
      command:
        - python
        - -c
        - |
          import time
          from pathlib import Path
          stat_path = Path('/sys/fs/cgroup/cpu.stat')
          cpu_max = Path('/sys/fs/cgroup/cpu.max').read_text().strip()
          def read_stat():
              return {key: int(value) for key, value in (line.split() for line in stat_path.read_text().splitlines())}
          before = read_stat()
          end = time.monotonic() + 20
          operations = 0
          while time.monotonic() < end:
              operations += 1
          after = read_stat()
          print(f'cpu.max={cpu_max}')
          print(f'operations={operations}')
          print(f'nr_periods_delta={after.get("nr_periods", 0) - before.get("nr_periods", 0)}')
          print(f'nr_throttled_delta={after.get("nr_throttled", 0) - before.get("nr_throttled", 0)}')
      resources:
        requests:
          cpu: 100m
          memory: 64Mi
        limits:
          memory: 128Mi
YAML
kubectl -n atlas-resource-practice wait --for=condition=Ready pod/cpu-unlimited --timeout=120s
kubectl -n atlas-resource-practice wait --for=jsonpath='{.status.phase}'=Succeeded pod/cpu-unlimited --timeout=120s
kubectl -n atlas-resource-practice logs cpu-unlimited
```

Now run a distinct memory-limit case. The process attempts to allocate 256 MiB
under a 128 MiB container limit; the Pod is expected to terminate, but record
the actual result rather than assuming it:

```bash
kubectl -n atlas-resource-practice apply -f - <<'YAML'
apiVersion: v1
kind: Pod
metadata:
  name: memory-limited
spec:
  restartPolicy: Never
  containers:
    - name: worker
      image: python:3.13-alpine
      command: ["python", "-c", "x=bytearray(256*1024*1024); print(len(x))"]
      resources:
        requests:
          cpu: 100m
          memory: 64Mi
        limits:
          cpu: 200m
          memory: 128Mi
YAML
kubectl -n atlas-resource-practice wait --for=jsonpath='{.status.phase}'=Failed pod/memory-limited --timeout=120s || true
kubectl -n atlas-resource-practice get pod memory-limited -o wide
kubectl -n atlas-resource-practice describe pod memory-limited
kubectl -n atlas-resource-practice logs memory-limited
```

If the runtime reports `OOMKilled`, capture the container state and events.
If the allocation succeeds or the Pod fails differently, report that result;
do not label it an OOM kill without the runtime evidence.

### Cleanup

```bash
kubectl delete namespace atlas-resource-practice --wait=true --timeout=120s
kubectl get namespace atlas-resource-practice
```

The final command should report that the namespace was not found. This removes
only the named namespace. It does not remove or stop EKS nodes or the cluster.
If deletion times out, stop and investigate the namespace's remaining resources
or finalizers; do not force-remove the namespace.

## Trade-offs

Requests set too low pack pods tightly and risk contention; too high and you pay for idle capacity. Limits set too low throttle; none at all lets one noisy pod slow its neighbours. There's no universal answer: measure and revisit.
