---
title: "Scaling pods and letting nodes follow: HPA and node autoscaling"
description: How the Horizontal Pod Autoscaler (HPA) coordinates with node autoscaling (Karpenter and EKS Auto Mode). Metrics-server requirements, calculation formulas, stabilization windows, and PodDisruptionBudgets.
sidebar:
  order: 9
  label: "Pod and node autoscaling"
atlas:
  type: lesson
  status: locally-tested
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-22
  level: intermediate
  environment: local
  services: [EKS]
  tested_with:
    - Amazon EKS 1.37, Kubernetes metrics-server v0.7.2
    - kubectl 1.37.0
  competencies:
    - eks.autoscaling.pods
  references:
    - title: Kubernetes Documentation — Horizontal Pod Autoscaler
      url: https://kubernetes.io/docs/tasks/run-application/horizontal-pod-autoscale/
    - title: Amazon EKS Best Practices Guide — Horizontal Pod Autoscaler
      url: https://docs.aws.amazon.com/eks/latest/best-practices/application.html
    - title: Karpenter Documentation — Overview
      url: https://karpenter.sh/docs/
  known_limitations:
    - Demonstrates HPA scaling based on CPU metrics with metrics-server. External metrics (e.g. SQS queue length via KEDA) follow the same controller dynamics but require installing custom metrics adapters.
---

Autoscaling on Amazon EKS requires understanding a fundamental rule of cloud container operations: **You do not scale EC2 nodes based on cluster-wide CPU utilization.**

Instead, autoscaling in Kubernetes is a two-tier, decoupled system:
1. **Tier 1 (Pod Scaling)**: The **Horizontal Pod Autoscaler (HPA)** scales the number of *Pods* up or down based on application workload metrics (CPU, memory, or SQS queue depth).
2. **Tier 2 (Node Provisioning)**: The **Node Autoscaler** (Karpenter or EKS Auto Mode) observes *unscheduled, Pending Pods* and provisions new EC2 instances just in time to host them.

```text
Traffic Surge
     │
     ▼
┌────────────────────────────────────────────────────────┐
│ 1. HPA observes CPU > 70% of requests                  │
│    Calculates desired replicas: scales from 2 to 10    │
└───────────────────────────┬────────────────────────────┘
                            │
                            ▼
┌────────────────────────────────────────────────────────┐
│ 2. Deployment schedules 8 new Pods                     │
│    Node 1 has space for 2 pods.                        │
│    Remaining 6 pods stay in "Pending" status!          │
└───────────────────────────┬────────────────────────────┘
                            │
                            ▼
┌────────────────────────────────────────────────────────┐
│ 3. Karpenter / EKS Auto Mode detects Pending Pods      │
│    Calculates exact CPU/RAM required for 6 pods:       │
│    Launches one c6a.xlarge instance in 35 seconds.     │
└────────────────────────────────────────────────────────┘
```

---

## 1. How the Horizontal Pod Autoscaler (HPA) Works

The HPA is a built-in Kubernetes controller running inside `kube-controller-manager`. Every 15 seconds (by default), it queries the **Metrics API** (provided by `metrics-server`) to measure current resource usage across all pods in a Deployment.

### The Scaling Calculation Formula

The HPA computes the desired replica count using this exact formula:

$$\text{desiredReplicas} = \left\lceil \text{currentReplicas} \times \left( \frac{\text{currentMetricValue}}{\text{desiredMetricValue}} \right) \right\rceil$$

For example:
- Current replicas = `4`
- Target CPU utilization = `50%`
- Current observed CPU utilization = `75%`
- Calculation: $\lceil 4 \times (75 / 50) \rceil = \lceil 4 \times 1.5 \rceil = \mathbf{6\text{ replicas}}$

The HPA immediately updates the Deployment's `spec.replicas` from 4 to 6.

> [!IMPORTANT]
> **The Requirement for CPU Requests**:
> Percentage CPU utilization in HPA is calculated as:
> $$\frac{\text{Current Millicores Used}}{\text{Requested Millicores}} \times 100$$
> If your container does **not** specify `resources.requests.cpu`, the HPA cannot calculate a percentage, and the HPA status will show `<unknown>/50%` and fail to scale! Always set CPU requests on every autoscaled container.

---

## 2. Defining a Declarative HPA

Create an `autoscaling/v2` HPA manifest:

```yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: api-autoscaler
  namespace: default
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: api-deployment
  minReplicas: 2
  maxReplicas: 10
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 70
    - type: Resource
      resource:
        name: memory
        target:
          type: AverageValue
          averageValue: 500Mi
  behavior:
    scaleDown:
      stabilizationWindowSeconds: 300   # Wait 5 minutes of low traffic before scaling down
      policies:
        - type: Percent
          value: 25                     # Don't scale down more than 25% of pods per minute
          periodSeconds: 60
    scaleUp:
      stabilizationWindowSeconds: 0     # React to traffic spikes immediately
      policies:
        - type: Percent
          value: 100                    # Allow doubling replica count every 15 seconds
          periodSeconds: 15
```

---

## 3. Stabilization Windows and Preventing Thrashing

In high-traffic systems, traffic fluctuates rapidly. Without stabilization:
- A traffic burst causes HPA to scale from 2 to 10 pods.
- Two minutes later, traffic dips; HPA scales down to 2 pods.
- One minute later, traffic spikes again; HPA scales back up.

This is called **thrashing (flapping)**. It burns CPU, causes database connection storms, and leads to dropped requests.

The `behavior.scaleDown.stabilizationWindowSeconds` setting (default: 300 seconds / 5 minutes) solves this:
- The HPA constantly records desired replica calculations over the past 5 minutes.
- When traffic drops, the HPA picks the **highest** replica count calculated within the last 5 minutes.
- Only after traffic remains low for a full 5 consecutive minutes will pods begin scaling down.

---

## 4. Protecting Availability During Scale-Down: PodDisruptionBudgets

When HPA scales down, or when Karpenter consolidates underutilized EC2 nodes, pods are evicted and terminated.

To prevent outages, you must define a **PodDisruptionBudget (PDB)**:

```yaml
apiVersion: policy/v1
kind: PodDisruptionBudget
metadata:
  name: api-pdb
  namespace: default
spec:
  minAvailable: 1
  selector:
    matchLabels:
      app: api
```

The PDB tells Kubernetes: *"At least 1 replica of this application must remain running and Ready at all times. If Karpenter or HPA wants to delete a pod, it must wait until replacement pods are completely healthy."*

---

## 5. Common Autoscaling Pitfalls

1. **Targeting 90%+ CPU Utilization**:
   - Setting `averageUtilization: 90%` leaves almost no headroom. By the time HPA notices the spike, calculates replicas, launches pods, and waits for application startup, existing pods are already at 100% CPU and dropping user requests. Set target utilization between **60% and 75%**.
2. **Missing `metrics-server`**:
   - If `kubectl get hpa` displays `TARGETS: <unknown>/70%`, check if `metrics-server` is deployed in `kube-system`:
     ```bash
     kubectl get deployment metrics-server -n kube-system
     ```
3. **Competing Autoscalers**:
   - Never use HPA on the same Deployment with manual imperative scaling (`kubectl scale`), or with the Vertical Pod Autoscaler (VPA) in `Auto` mode on CPU/memory. They will fight each other in an infinite reconciliation loop.

---

## Check Yourself

<details>
<summary>1. A Deployment has 2 replicas, each with <code>resources.requests.cpu: 500m</code>. Traffic surges, and both pods consume 1000m CPU. The HPA target is 50%. How many desired replicas will the HPA calculate?</summary>

- Current CPU used per pod = `1000m`
- Current CPU requested per pod = `500m`
- Current utilization = $(1000 / 500) \times 100 = 200\%$
- Target utilization = $50\%$
- Calculation: $\lceil 2 \times (200 / 50) \rceil = \lceil 2 \times 4 \rceil = \mathbf{8\text{ replicas}}$.
The HPA will instruct the Deployment to scale to 8 replicas.

</details>

<details>
<summary>2. Why does Karpenter or EKS Auto Mode provision a new EC2 node when HPA scales out, but Cluster Autoscaler based on AWS Auto Scaling Groups (ASGs) took 5–10 minutes to do the same?</summary>

Traditional Cluster Autoscaler relied on AWS EC2 Auto Scaling Groups with pre-defined launch templates. It had to increment ASG desired counts, wait for EC2 launch events, run instance initialization scripts, and join nodes to the cluster. **Karpenter / EKS Auto Mode** bypasses ASGs entirely: it communicates directly with the Amazon EC2 Fleet API, selects the exact optimal instance type on the fly based on the pending pods' requirements, and boots lightweight nodes that join the cluster in 30–45 seconds.

</details>

---

## Related

- [Kubernetes workloads: Pods, Deployments and Services](/eks/workloads/): foundational Deployment primitives.
- [Set pod requests and limits](/practices/eks-requests-limits/): why accurate CPU and memory requests make HPA work.
- [Observe EKS pod autoscaling under bounded load](/practices/eks-hpa-autoscaling/): exercise HPA scale-out and inspect whether node capacity follows.
- [What EKS Auto Mode runs for you](/eks/auto-mode-components/): how Auto Mode handles node provisioning automatically.
