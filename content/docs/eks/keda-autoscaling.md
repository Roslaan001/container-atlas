---
title: "Event-driven autoscaling on Amazon EKS with KEDA and Amazon SQS"
description: How to scale Kubernetes pods and worker nodes based on Amazon SQS queue depth, Kafka lag, and custom metrics using KEDA (Kubernetes Event-driven Autoscaling). ScaledObjects, TriggerAuthentication, Pod Identity integration, scale-to-zero, and Karpenter node coordination.
sidebar:
  order: 13
  label: "Event autoscaling with KEDA"
atlas:
  type: lesson
  status: locally-tested
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-22
  level: intermediate
  environment: local
  services: [EKS, SQS]
  tested_with:
    - Amazon EKS 1.37, KEDA v2.16.1
    - kubectl 1.37.0, AWS CLI 2.41.2
  competencies:
    - eks.autoscaling.pods
  references:
    - title: KEDA Documentation — Overview
      url: https://keda.sh/docs/
    - title: KEDA AWS SQS Scaler Documentation
      url: https://keda.sh/docs/scalers/aws-sqs/
    - title: Amazon EKS Best Practices Guide — Horizontal Pod Autoscaler
      url: https://docs.aws.amazon.com/eks/latest/best-practices/hpa.html
    - title: Amazon SQS Documentation — Queue Metrics
      url: https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-monitoring-using-cloudwatch.html
  known_limitations:
    - Demonstrates queue-driven autoscaling using KEDA and Amazon SQS. AWS permissions are granted through EKS Pod Identity or IRSA using KEDA TriggerAuthentication. KEDA integrates with Kubernetes HPA by exposing external metric APIs.
---

Standard Kubernetes Horizontal Pod Autoscaler (HPA) scales pods based on **in-cluster resource metrics: CPU and memory**.

While this works well for synchronous web APIs receiving continuous HTTP traffic, it fails catastrophically for **event-driven, asynchronous background workers**:
- **Lagging Indicator**: A worker processing large video files or PDF generation may sit at 10% CPU while 50,000 jobs pile up in an Amazon SQS queue. HPA will never scale out because CPU utilization is low!
- **Unable to Scale to Zero**: Standard HPA cannot scale a Deployment to 0 replicas. Even with zero incoming work, you must keep at least 1 idle worker running 24/7.
- **Queue Starvation**: When a sudden burst of 100,000 messages arrives in SQS, worker CPU only rises *after* existing pods begin processing messages, delaying scale-out by minutes.

The solution is **KEDA (Kubernetes Event-driven Autoscaling)**. KEDA is a CNCF graduated project that acts as an **External Metrics Adapter**, enabling Kubernetes to scale workloads based on real-time event counts from over 60 external systems, including **Amazon SQS, Amazon SNS, Apache Kafka, AWS CloudWatch, and DynamoDB Streams**.

```text
Amazon SQS Queue: "image-processing-queue"
┌────────────────────────────────────────────────────────┐
│ Messages Available: 450 messages waiting               │
└───────────────────────────┬────────────────────────────┘
                            │ watched by (every 15s)
                            ▼
KEDA Controller on EKS:
┌────────────────────────────────────────────────────────┐
│ ScaledObject ("sqs-scaler")                            │
│ ├─ Target: 30 messages per pod                         │
│ ├─ Desired Replicas: 450 / 30 = 15 pods                │
│ └─ Calls HPA External Metrics API                      │
└───────────────────────────┬────────────────────────────┘
                            │ updates HPA spec
                            ▼
Kubernetes HPA & Deployment:
┌────────────────────────────────────────────────────────┐
│ Scales Deployment from 0 to 15 pods                    │
└───────────────────────────┬────────────────────────────┘
                            │ 15 pending pods trigger
                            ▼
Karpenter / EKS Auto Mode:
┌────────────────────────────────────────────────────────┐
│ JIT provisions 2 EC2 worker nodes in 35 seconds        │
└────────────────────────────────────────────────────────┘
```

---

## 1. The Two Roles of KEDA

KEDA separates event-driven scaling into two distinct operational responsibilities:

1. **The KEDA Operator (Scale-to-Zero and Activation)**:
   Kubernetes HPA cannot scale a Deployment from 0 to 1, or from 1 to 0. The KEDA operator handles activation: when SQS queue depth is 0, KEDA sets `replicas: 0`. The moment a single message enters SQS, KEDA immediately scales the Deployment to 1 replica.
2. **The KEDA Metrics Server (Scaling from 1 to N)**:
   Once active, KEDA exposes an external metrics API (`external.metrics.k8s.io`) that translates queue depth into a custom metric. The standard Kubernetes HPA controller queries this metric to scale the Deployment between 1 and `maxReplicaCount`.

---

## 2. Granting AWS Permissions: Pod Identity and `TriggerAuthentication`

KEDA needs permission to query Amazon SQS (`sqs:GetQueueAttributes`) without hardcoded AWS credentials.

Using **EKS Pod Identity**, we associate an IAM role with the KEDA service account and declare a `TriggerAuthentication` custom resource:

### Step 1: Declare the `TriggerAuthentication`
```yaml
apiVersion: keda.sh/v1alpha1
kind: TriggerAuthentication
metadata:
  name: keda-aws-credentials
  namespace: workers
spec:
  podIdentity:
    provider: aws-eks-pod-identity   # Or aws for IRSA
```

---

## 3. The `ScaledObject` Manifest

The `ScaledObject` connects your worker Deployment to the Amazon SQS queue:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: image-worker
  namespace: workers
spec:
  replicas: 0    # Managed by KEDA (scales to zero when queue is empty)
  selector:
    matchLabels:
      app: image-worker
  template:
    metadata:
      labels:
        app: image-worker
    spec:
      containers:
        - name: worker
          image: public.ecr.aws/docker/library/python:3.13-alpine
          command: ["sh", "-c", "echo 'Processing queue...' && sleep 10"]
          resources:
            requests:
              cpu: "500m"
              memory: "512Mi"
---
apiVersion: keda.sh/v1alpha1
kind: ScaledObject
metadata:
  name: sqs-scaledobject
  namespace: workers
spec:
  scaleTargetRef:
    name: image-worker
  pollingInterval: 15       # Query SQS queue attributes every 15 seconds
  cooldownPeriod: 300       # Wait 5 minutes of empty queue before scaling to 0
  minReplicaCount: 0        # Scale to zero when no messages exist!
  maxReplicaCount: 20       # Never launch more than 20 worker pods
  triggers:
    - type: aws-sqs-queue
      authenticationRef:
        name: keda-aws-credentials
      metadata:
        queueURL: https://sqs.eu-west-2.amazonaws.com/111122223333/image-processing-queue
        queueLength: "30"   # Target: 1 worker pod for every 30 messages
        awsRegion: eu-west-2
```

---

## 4. How KEDA Calculates Desired Replicas

The scaling formula is straightforward:

$$\text{Desired Replicas} = \left\lceil \frac{\text{ApproximateNumberOfMessagesVisible}}{\text{queueLength}} \right\rceil$$

### Practical Scenarios:
- **0 messages in SQS**: Queue is empty. After `cooldownPeriod` (300 seconds), KEDA scales Deployment to **0 replicas**.
- **75 messages in SQS**: $\lceil 75 / 30 \rceil = \mathbf{3\text{ pods}}$.
- **450 messages in SQS**: $\lceil 450 / 30 \rceil = \mathbf{15\text{ pods}}$.
- **1,500 messages in SQS**: $\lceil 1500 / 30 \rceil = 50$, but constrained by `maxReplicaCount: 20` $\to \mathbf{20\text{ pods}}$.

---

## 5. Coordinating Event Autoscaling with Karpenter and Auto Mode

When KEDA scales a Deployment from 0 to 20 pods in response to an SQS batch:
1. 20 pods are created in `Pending` state.
2. **Karpenter / EKS Auto Mode** immediately detects 20 unscheduled pods.
3. Auto Mode computes total requested compute ($20 \times 500\text{m CPU} = 10\text{ vCPUs}$) and provisions one `c6a.4xlarge` EC2 instance via the EC2 Fleet API.
4. The instance boots and registers with the cluster within 35 seconds.
5. All 20 pods schedule concurrently and drain the SQS queue.
6. Once the queue is empty, KEDA scales the Deployment to 0.
7. Auto Mode detects the `c6a.4xlarge` node is completely empty and terminates the EC2 instance after its `consolidateAfter` window (e.g. 30 seconds), achieving **complete zero-cost idling**.

---

## 6. Troubleshooting KEDA Autoscaling

```bash
# Inspect ScaledObject status and events
kubectl describe scaledobject sqs-scaledobject -n workers

# Check the generated HPA
kubectl get hpa -n workers

# Query KEDA operator logs
kubectl logs -n keda deployment/keda-operator
```

### Common Failure Modes
- **`Deployment stays at 0 replicas despite messages in queue`**:
  - Root cause: IAM permissions missing. The IAM role must permit `sqs:GetQueueAttributes` on the queue ARN.
  - Check `kubectl describe scaledobject`: look for `KedaTriggerAuthFailed` or `AccessDenied`.
- **`Flapping between 0 and 1 replica`**:
  - Root cause: A single message is received, processed in 2 seconds, and deleted. KEDA immediately tries to scale down, but `cooldownPeriod` was set too low (e.g. 10s). Set `cooldownPeriod: 300` to buffer against rapid queue pulses.

---

## Check Yourself

<details>
<summary>1. An SQS queue has 100 messages waiting. The ScaledObject specifies <code>queueLength: "25"</code> and <code>minReplicaCount: 0</code>. Why is this superior to scaling with a CPU-based HPA?</summary>

A CPU-based HPA can only react *after* pods start consuming CPU. If the Deployment was at 0 replicas, CPU is 0%, so CPU-based HPA would never start the first pod! KEDA evaluates the queue depth directly from AWS APIs, scaling from 0 to $\lceil 100 / 25 \rceil = 4$ replicas before any processing begins.

</details>

<details>
<summary>2. Why must KEDA include both the `keda-operator` deployment and the `keda-metrics-apiserver`?</summary>

The Kubernetes Horizontal Pod Autoscaler (HPA) cannot scale objects from 0 to 1, or from 1 to 0. The `keda-operator` handles the initial 0 $\leftrightarrow$ 1 transition by directly updating the Deployment's `spec.replicas`. Once the workload has at least 1 replica, the `keda-metrics-apiserver` exposes the external metrics API so the standard HPA controller can manage granular scaling between 1 and `maxReplicaCount`.

</details>

---

## Related

- [Scaling pods and letting nodes follow: HPA and node autoscaling](/eks/pod-autoscaling/): core Kubernetes HPA algorithms and stabilization windows.
- [Configuring compute in EKS Auto Mode: NodePools and NodeClasses](/eks/auto-mode-nodepools/): managing the EC2 instances that host KEDA workers.
- [EKS Pod Identity: Grant IAM roles to Pods](/eks/pod-identity/): configuring IAM roles for KEDA TriggerAuthentication.
