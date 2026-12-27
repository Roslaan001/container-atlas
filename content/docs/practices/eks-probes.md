---
title: Configure EKS probes for how your application behaves
description: AWS's EKS guidance on liveness, readiness and startup probes, and what we measured when probes didn't match the application.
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
    - foundations.health.checks
  references:
    - title: Running highly-available applications (Amazon EKS Best Practices Guide)
      url: https://docs.aws.amazon.com/eks/latest/best-practices/application.html
    - title: Kubernetes, configure liveness, readiness and startup probes
      url: https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/
  known_limitations:
    - Probe scenarios were run on EKS Auto Mode on 2026-11-19, 2026-11-21, and again on 2026-12-26. The latest run and cleanup results are recorded in evidence/eks/practice-runs-2026-12-26.md.
---

## AWS guidance

From [Running highly-available applications](https://docs.aws.amazon.com/eks/latest/best-practices/application.html) in the Amazon EKS Best Practices Guide:

- **Liveness probes** detect a process that is running but stuck, so that the kubelet can restart it. Make sure your application can't reach a state where **all pods fail liveness at once**: Kubernetes would replace every pod and take the application offline.
- **Don't make liveness or readiness probes depend on anything external to the pod**, such as a database. An unresponsive database shouldn't make your pods fail their probes.
- **Readiness probes** detect temporary unavailability. A failing readiness probe stops traffic to the pod without restarting it.
- **Use a startup probe for applications that take longer to start.** Until it succeeds, the other probes are disabled.

## Evidence

From the [health checks lesson](/foundations/health-checks/), on EKS Auto Mode:

| Probe configuration | Result after about 5 minutes |
|---|---|
| Liveness probe on a path that returns 404 | **5 restarts** of an application that was working fine |
| 60-second startup, liveness probe only | **5 restarts, never ready**: killed before it could finish starting |
| 60-second startup, with a startup probe | **Ready, 0 restarts** |
| Readiness probe on a path that returns 404 | Never ready, 0 restarts, silently removed from the Service's endpoints |

## Latest AWS run

The 2026-12-26 rerun on EKS 1.37.3 reproduced the outcomes above: the wrong readiness path stayed unready without restarts and had no Service endpoint; the wrong liveness path and the slow-starting app without a startup probe each reached five restarts; and the startup-probe case became ready with zero restarts. The temporary cluster and namespaces were removed after the run. See the [run record](https://github.com/Roslaan001/container-atlas/blob/main/evidence/eks/practice-runs-2026-12-26.md).

## How to apply

1. Point probes at an endpoint that tests **this pod** only, not its dependencies.
2. Add a **startup probe** whenever startup can take longer than the liveness probe's failure threshold × period.
3. Make **liveness** lenient: it should fail only when a restart would actually fix the problem.
4. Use **readiness** for "don't send me traffic right now".

## How to check

```bash
# Probes configured on a deployment's containers
kubectl get deploy <name> -o jsonpath='{range .spec.template.spec.containers[*]}{.name}{"\n  startup: "}{.startupProbe}{"\n  liveness: "}{.livenessProbe}{"\n  readiness: "}{.readinessProbe}{"\n"}{end}'
# Restarts caused by liveness probes
kubectl get events -A --field-selector reason=Killing | grep -i "liveness"
```

## Trade-offs

A lenient liveness probe leaves a genuinely stuck pod running for longer. A strict one risks restarting healthy pods, or all of them at once. Start lenient and tighten only with evidence.
