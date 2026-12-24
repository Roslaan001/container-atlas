---
title: Observe EKS pod autoscaling under bounded load
description: Configure a capped Horizontal Pod Autoscaler, generate a finite request load, and trace metrics through replicas to node scheduling.
atlas:
  type: practice
  services: [EKS]
  status: aws-verified
  verified_by: [Roslaan001]
  last_reviewed: 2026-12-22
  level: intermediate
  environment: aws
  competencies:
    - eks.autoscaling.pods
    - eks.resources.requests-limits
  references:
    - title: Kubernetes HorizontalPodAutoscaler walkthrough
      url: https://kubernetes.io/docs/tasks/run-application/horizontal-pod-autoscale-walkthrough/
    - title: Kubernetes Horizontal Pod Autoscaling concepts
      url: https://kubernetes.io/docs/concepts/workloads/autoscaling/horizontal-pod-autoscale/
    - title: EKS Auto Mode best practices
      url: https://docs.aws.amazon.com/eks/latest/best-practices/automode.html
  aws_region: eu-west-2
  tested_with:
    - Amazon EKS 1.37.1 with EKS Auto Mode; system nodes c6g.large and general-purpose node c6a.large
    - Amazon EKS Metrics Server add-on v0.9.2-eksbuild.1
    - kubectl v1.37.0
  known_limitations:
    - >-
      The initial run found and corrected two command defects: the generated
      container is named hpa-example, and a completed Pod must be waited on by
      status.phase=Succeeded rather than a Complete condition. Both corrected
      commands were rerun on EKS 1.37 with kubectl 1.37 on 2026-12-22.
    - The HPA maximum limits application replicas, not node count or hourly AWS charges. EKS Auto Mode may provision billable nodes if existing capacity cannot schedule the Pods.
    - The example web image and BusyBox load-generator image are fetched from public registries. Check image policy and registry access before applying them.
    - The example image reference is not digest-pinned. Capture the resolved Pod image ID with the assessment evidence.
    - In the recorded run, the workload scaled to three replicas on existing general-purpose capacity; it did not cause another node to be provisioned during the load window. Auto Mode later removed one idle system node, so its node lifecycle is distinct from the HPA replica change.
  assessment:
    mode: practical
    objective: Explain the HPA feedback loop and distinguish pod replica scaling from EKS node provisioning.
    task: |
      In a dedicated non-production EKS cluster with a working Metrics API, deploy the Kubernetes HPA example, cap the HPA at three replicas, and issue a finite 300-request load. Capture the HPA metric, desired and ready replicas, Pod events and node state before, during and after load. Explain whether node provisioning was needed and what happened during scale-in.
    acceptance_criteria:
      - Record the cluster context, Kubernetes version, Metrics API availability, HPA target, minimum and maximum replicas, the Deployment CPU request, and the resolved Pod image ID.
      - Capture HPA metrics and desired/ready replica counts before, during and after the bounded load.
      - Use Pod events and node state to identify whether pending replicas required additional node capacity.
      - Explain the difference between HPA replica changes and node autoscaling, including scale-up delay and cost implications.
      - Remove only the exercise namespace and verify no exercise workload remains; do not delete or alter the cluster.
    evidence: command-output
    evaluation: self-assessed
---

This exercise makes the HPA control loop observable. It uses a dedicated EKS
cluster and a short, finite request burst. It does not create a cluster, install
an autoscaler, or create AWS resources automatically. The HPA is capped at three
application replicas, but the EKS cluster's node autoscaler can still add
billable compute when Pods cannot fit. Use a cluster where you are allowed to
run a small test and where any resulting node cost is acceptable.

## Check prerequisites

Confirm the current context and that the resource Metrics API returns data. If
the metrics command fails, stop here and ask the cluster owner to provide a
supported Metrics API; do not install cluster-wide components as part of this
practice.

```bash
kubectl config current-context
kubectl version
kubectl top nodes
kubectl create namespace atlas-hpa-practice
```

## Deploy the example and a capped HPA

Use the namespace-local equivalent of the maintained Kubernetes example. It
creates a Deployment with a 200m CPU request and a ClusterIP Service. The HPA
target is 50% of that request, with a maximum of three Pods:

```bash
kubectl -n atlas-hpa-practice create deployment php-apache \
  --image=registry.k8s.io/hpa-example --port=80
kubectl -n atlas-hpa-practice patch deployment php-apache --type=strategic -p \
  '{"spec":{"template":{"spec":{"containers":[{"name":"hpa-example","resources":{"requests":{"cpu":"200m"},"limits":{"cpu":"500m"}}}]}}}}'
kubectl -n atlas-hpa-practice expose deployment php-apache --port=80
kubectl -n atlas-hpa-practice autoscale deployment php-apache --cpu=50% --min=1 --max=3
kubectl -n atlas-hpa-practice get pods -o jsonpath='{range .items[*]}{.metadata.name}{"\t"}{range .status.containerStatuses[*]}{.imageID}{"\n"}{end}{end}'
```

Use only the namespace-local commands above for the rest of the exercise. Wait
until one Pod is Ready and the HPA shows a numeric current metric. If the
current metric is `<unknown>`, the HPA cannot make a meaningful CPU decision.

## Produce bounded load and observe

The load generator makes 300 requests and then exits. It does not run an
unbounded loop. Capture the HPA and Deployment state before running it.

```bash
kubectl -n atlas-hpa-practice get hpa php-apache -o yaml > /tmp/atlas-hpa-before.yaml
kubectl -n atlas-hpa-practice get deployment php-apache -o wide
kubectl -n atlas-hpa-practice run atlas-hpa-load --image=busybox:1.36 \
  --restart=Never --command -- sh -c 'i=0; while [ "$i" -lt 300 ]; do wget -q -O /dev/null http://php-apache; i=$((i+1)); done'
kubectl -n atlas-hpa-practice get hpa php-apache --watch
```

Stop the watch after the load Pod completes, then capture the resulting state.
HPA reconciliation is periodic; do not assume it will reach three replicas or
react immediately to this short burst.

```bash
kubectl -n atlas-hpa-practice wait --for=jsonpath='{.status.phase}'=Succeeded pod/atlas-hpa-load --timeout=120s
kubectl -n atlas-hpa-practice get hpa,deploy,pods -o wide
kubectl -n atlas-hpa-practice describe hpa php-apache
kubectl -n atlas-hpa-practice get events --sort-by=.lastTimestamp
kubectl get nodes -o wide
```

Record actual results, including when the HPA did not scale. Compare HPA desired
replicas with Deployment ready replicas, then inspect scheduling events and
nodes to determine whether node capacity constrained the rollout. After the
load stops, observe scale-in only as long as the test window and cost allow.

## Cleanup

```bash
kubectl delete namespace atlas-hpa-practice --wait=true --timeout=120s
kubectl get namespace atlas-hpa-practice
```

The namespace check should report `NotFound`. This removes the exercise Pods,
Service and HPA. It does not delete the EKS cluster or manually remove nodes;
Auto Mode or another node autoscaler owns node lifecycle.
If deletion times out, stop and investigate the namespace's remaining resources
or finalizers; do not force-remove the namespace.

## Recorded AWS run

The 2026-12-22 run used an isolated EKS 1.37 Auto Mode cluster and the
AWS-managed Metrics Server add-on as a cluster prerequisite. The corrected
patch created the Deployment with a 200m CPU request and 500m limit. The HPA
reported a numeric metric before load, rose to 134% and 249% of the 50% target
during the finite request burst, and increased the Deployment from one to three
replicas. The three replicas scheduled on an existing general-purpose node.
After load ended, CPU returned to 0% and HPA scaled back to one replica after
its stabilization window. The burst did not require another node; Auto Mode
later removed one idle system node independently of the HPA change.

See [the captured run notes](https://github.com/Roslaan001/container-atlas/blob/main/evidence/eks-hpa-autoscaling/README.md) for
versions, image digests, observed node state and cleanup results. This is a
bounded synthetic exercise and does not demonstrate production capacity or
force node scale-out.
