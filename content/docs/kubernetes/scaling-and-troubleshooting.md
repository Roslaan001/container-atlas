---
title: Kubernetes scaling and troubleshooting
description: Investigate common Pod and Service failures and understand application and node autoscaling control loops.
sidebar:
  order: 7
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: intermediate
  environment: conceptual
  competencies: [kubernetes.scale.troubleshoot]
  references:
    - title: Debugging applications
      url: https://kubernetes.io/docs/tasks/debug/debug-application/
    - title: Horizontal Pod Autoscaling
      url: https://kubernetes.io/docs/tasks/run-application/horizontal-pod-autoscale/
    - title: Vertical Pod Autoscaling concepts
      url: https://github.com/kubernetes/autoscaler/tree/master/vertical-pod-autoscaler
    - title: Cluster autoscaling concepts
      url: https://kubernetes.io/docs/concepts/cluster-administration/node-autoscaling/
  known_limitations:
    - The commands and exercise were reviewed against Kubernetes documentation rather than executed in a recorded local cluster run.
    - VPA and node autoscaler implementations are commonly installed separately and are not a universal built-in capability; implementation support varies by distribution.
---

Prerequisites: [Kubernetes networking and DNS](/kubernetes/networking-and-dns/), [configuration and storage](/kubernetes/configuration-and-storage/), and [resources and scheduling](/kubernetes/resources-and-scheduling/).

## Learning objectives

- Investigate Pending, CrashLoopBackOff, ImagePullBackOff and unhealthy service symptoms with evidence.
- Use events, current/previous logs, status and probes in a useful order.
- Distinguish HPA, VPA and node autoscaling responsibilities.

## Evidence before fixes

```sh
kubectl get pods -A -o wide
kubectl describe pod POD -n NAMESPACE
kubectl logs POD -n NAMESPACE --all-containers
kubectl logs POD -n NAMESPACE --previous
kubectl get events -n NAMESPACE --sort-by=.lastTimestamp
```

These read cluster state and can reveal sensitive names or metadata. Confirm context first and redact shared output. `--previous` asks for logs from a prior terminated container instance where available (pass `-c CONTAINER` or `--all-containers` on multi-container Pods). Events are short-lived in many clusters; absence of an event is not proof that an action did not occur.

**Pending**: inspect scheduler events, resource requests, node capacity, selectors, affinity and taints. **CrashLoopBackOff**: inspect last state, exit code, previous logs, probes and configuration. **ImagePullBackOff**: check image reference, registry auth and node network. **Service without endpoints**: compare selectors, labels and readiness. Change one likely cause at a time and verify recovery.

## Scaling control loops

The **Horizontal Pod Autoscaler (HPA)** adjusts replica count from metrics and target configuration; resource-based scaling depends on usable metrics and resource requests. The **Vertical Pod Autoscaler (VPA)** recommends or adjusts container resource sizing depending on mode and installation. **Node autoscaling** adds/removes compute capacity to fit unschedulable Pods and utilization policies. Karpenter and Cluster Autoscaler are implementations with different operational models; neither automatically replaces workload-level scaling.

Autoscaling has delays, limits and costs. Check stabilization behavior, minimum/maximum counts, disruption impact, quotas and downstream capacity. Scaling out can worsen pressure on a shared database.

## Security, exercise and further work

Do not paste logs containing tokens, user data or internal endpoints into public issues. Exercise in a local cluster: introduce a bad image name, identify events, correct it and verify rollout. Then create a CPU-based HPA only if the cluster has a compatible metrics provider; otherwise explain which prerequisite is missing instead of claiming scaling works.

Next: [control-plane scheduling and reconciliation](/kubernetes/control-plane-scheduling-and-reconciliation/), followed by [API extensibility](/kubernetes/api-extensibility/), [the networking data plane](/kubernetes/networking-dataplane/), and then [Amazon EKS](/eks/).
