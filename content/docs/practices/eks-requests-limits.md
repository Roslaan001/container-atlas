---
title: Set CPU requests and limits deliberately on EKS
description: AWS's EKS guidance on sizing requests and limits, and what a CPU limit actually does to your application's speed.
atlas:
  type: practice
  services: [EKS]
  status: draft
  last_reviewed: 2026-12-20
  level: intermediate
  environment: aws
  aws_region: eu-west-2
  tested_with:
    - Amazon EKS 1.37 with EKS Auto Mode, c6a.large node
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
    - Each measurement was repeated three times with one pod at a time on the node. The AWS guidance was checked against the AWS page on the date above.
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
three short-lived Pods. On EKS Auto Mode, scheduling these Pods can cause a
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
      command: ["python", "-c", "import time; end=time.monotonic()+20; x=0\nwhile time.monotonic()<end: x=(x+1)%1000003\nprint(x)"]
      resources:
        requests:
          cpu: 100m
          memory: 64Mi
        limits:
          cpu: 200m
          memory: 128Mi
YAML
kubectl -n atlas-resource-practice get pod cpu-limited -w
```

Keep the watch open in one terminal. While the Pod is still `Running`, inspect
the container's cgroup counters from a second terminal if the image and runtime
expose them:

```bash
kubectl -n atlas-resource-practice exec cpu-limited -- cat /sys/fs/cgroup/cpu.max
kubectl -n atlas-resource-practice exec cpu-limited -- cat /sys/fs/cgroup/cpu.stat
```

Record `cpu.stat` before and after a run only if you can sample it while the
process is active; a completed short process may exit before the counters can
be read. Cgroup v1 uses different paths and fields. `kubectl top` requires a
working Metrics API and is not a substitute for the kernel throttling counters.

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
kubectl delete namespace atlas-resource-practice
kubectl get namespace atlas-resource-practice
```

The final command should report that the namespace was not found. This removes
only the named namespace. It does not remove or stop EKS nodes or the cluster.

## Trade-offs

Requests set too low pack pods tightly and risk contention; too high and you pay for idle capacity. Limits set too low throttle; none at all lets one noisy pod slow its neighbours. There's no universal answer: measure and revisit.
