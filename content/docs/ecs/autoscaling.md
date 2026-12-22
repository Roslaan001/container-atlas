---
title: "Amazon ECS autoscaling: Target tracking, step scaling, and capacity coordination"
description: A practical guide to autoscaling Amazon ECS services. Configuring Application Auto Scaling with target tracking on CPU, memory, and ALB request counts, tuning cooldown periods, and coordinating service scaling with infrastructure capacity.
sidebar:
  order: 6
  label: "Service Autoscaling"
atlas:
  type: lesson
  status: locally-tested
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-23
  level: intermediate
  environment: local
  services: [ECS, Fargate]
  tested_with:
    - AWS CLI 2.41.2
    - Amazon ECS API 2014-11-13
  competencies:
    - ecs.autoscaling.target-tracking
    - ecs.concepts.architecture
  references:
    - title: Amazon ECS service auto scaling
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/service-auto-scaling.html
    - title: Target tracking scaling policies for Amazon ECS
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/service-autoscaling-targettracking.html
    - title: Step scaling policies for Amazon ECS
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/service-autoscaling-stepscaling.html
  known_limitations:
    - Focuses on service-level task scaling with Application Auto Scaling. Underlying EC2 cluster capacity scaling via ECS Capacity Providers is explored in the companion capacity management lesson.
---

Scaling containerized applications on AWS requires distinguishing between two distinct layers of elasticity:
1. **Service Autoscaling**: Adjusting the `desiredCount` of ECS tasks up or down based on traffic load, queue depth, or resource utilization.
2. **Infrastructure Autoscaling**: Adding or removing underlying EC2 instances or capacity provider resources to accommodate those tasks.

On AWS Fargate, infrastructure scaling is completely managed by AWS (capacity is provisioned on demand as tasks scale). On ECS on EC2, service scaling must be tightly coordinated with EC2 Capacity Providers.

---

## 1. How Application Auto Scaling Works with ECS

Amazon ECS does not implement its own standalone autoscaling engine. Instead, it delegates service elasticity to **Application Auto Scaling** (`application-autoscaling`), the shared AWS service that also scales DynamoDB, Aurora replicas, and App Runner.

```text
┌────────────────────────────────────────────────────────┐
│               Amazon CloudWatch Metrics                │
│  (ECSServiceAverageCPUUtilization, ALBRequestCount)    │
└──────────────────────────┬─────────────────────────────┘
                           │ Metric Alarm Triggers
                           ▼
┌────────────────────────────────────────────────────────┐
│             Application Auto Scaling Policy            │
│          (Target Tracking / Step / Scheduled)          │
└──────────────────────────┬─────────────────────────────┘
                           │ Calls ecs:UpdateService
                           ▼ (Calculates new desiredCount)
┌────────────────────────────────────────────────────────┐
│                  Amazon ECS Service                    │
│   desiredCount: 2 ──► desiredCount: 6                  │
└──────────────────────────┬─────────────────────────────┘
                           │ Service Scheduler launches tasks
                           ▼
┌────────────────────────────────────────────────────────┐
│                   Data Plane (Tasks)                   │
│   [Task 1] [Task 2] [Task 3] [Task 4] [Task 5] [Task 6]│
└────────────────────────────────────────────────────────┘
```

### Setup Workflow:
1. **Register Scalable Target**: Define the minimum and maximum capacity bounds for your ECS service:
   ```bash
   aws application-autoscaling register-scalable-target \
     --service-namespace ecs \
     --scalable-dimension ecs:service:DesiredCount \
     --resource-id service/my-cluster/orders-api \
     --min-capacity 2 \
     --max-capacity 20
   ```
2. **Apply Scaling Policy**: Attach a target tracking, step scaling, or scheduled scaling policy to that scalable target.

---

## 2. Target Tracking Scaling Policies

Target tracking acts like a home thermostat: you specify a target metric value (e.g. 70% CPU utilization), and Application Auto Scaling automatically creates CloudWatch alarms that scale the service out when utilization rises and scale it in when utilization drops.

### Predefined Metrics

| Predefined Metric Name | Best Fit Workloads | Recommended Target Value |
|---|---|---|
| **`ECSServiceAverageCPUUtilization`** | CPU-bound web services, computational APIs, image processing | `60% – 70%` (Leaves 30% headroom for sudden traffic spikes) |
| **`ECSServiceAverageMemoryUtilization`** | Memory-heavy workloads with predictable consumption patterns | `70% – 80%` |
| **`ALBRequestCountPerTarget`** | I/O-bound web services where CPU does not reflect request throughput | Calculated based on load testing (e.g. 1,000 req/min per task) |

### Declarative Target Tracking Configuration
```json
{
  "PolicyName": "cpu-target-tracking-70",
  "ServiceNamespace": "ecs",
  "ResourceId": "service/my-cluster/orders-api",
  "ScalableDimension": "ecs:service:DesiredCount",
  "PolicyType": "TargetTrackingScaling",
  "TargetTrackingScalingPolicyConfiguration": {
    "TargetValue": 70.0,
    "PredefinedMetricSpecification": {
      "PredefinedMetricType": "ECSServiceAverageCPUUtilization"
    },
    "ScaleOutCooldown": 60,
    "ScaleInCooldown": 300
  }
}
```

---

## 3. Tuning Cooldown Periods: Preventing Scaling Thrashing

The most critical operational settings in a scaling policy are the **cooldown periods**:

### `ScaleOutCooldown` (Default: 0s, Recommended: 60s)
The time Application Auto Scaling waits after a scale-out event before evaluating another scale-out.
- Container tasks take time to start, pull images, pass health checks, and begin processing requests (typically 20–45s on Fargate).
- Setting `ScaleOutCooldown` too short can cause multiple duplicate scale-out events before the newly launched tasks have even begun accepting traffic, resulting in massive over-provisioning.

### `ScaleInCooldown` (Default: 300s, Recommended: 300s–600s)
The time Application Auto Scaling waits after a scale-in event before terminating additional tasks.
- Scale-in should always be conservative. If traffic dips briefly for 60 seconds, scaling in immediately causes **flapping** (rapid scale-in followed by an immediate emergency scale-out when traffic returns).
- A 300s (5-minute) cooldown ensures that traffic has genuinely subsided before terminating active capacity.

---

## 4. Step Scaling for Asynchronous & Bursty Workloads

Target tracking assumes metrics increase and decrease proportionally with task count. For asynchronous queue-processing workers (e.g. consuming messages from an **Amazon SQS** queue), target tracking is ineffective because 10,000 messages in a queue does not mean the current 2 workers are using 100% CPU.

For SQS queue workers, use **Step Scaling**:

```text
SQS Queue Depth (ApproximateNumberOfMessagesVisible):
┌──────────────────────────┬──────────────────────────┐
│ Messages in Queue        │ Scaling Action           │
├──────────────────────────┼──────────────────────────┤
│ 0 – 100                  │ Desired Count = 2 (Base) │
│ 101 – 1,000              │ Add +2 tasks             │
│ 1,001 – 5,000            │ Add +6 tasks             │
│ > 5,000                  │ Set desired count to 15  │
└──────────────────────────┴──────────────────────────┘
```

Step scaling applies adjustments in steps based on the magnitude of the CloudWatch alarm breach, allowing instantaneous burst capacity during massive queue surges.

---

## 5. Coordinating Service Scaling with EC2 Infrastructure

On AWS Fargate, scaling tasks from 2 to 20 is seamless because AWS provisions the underlying MicroVMs.

On **ECS on EC2**, scaling tasks without underlying host capacity leads to task placement failures:
```text
(service web) was unable to place a task because no container instance met all of its requirements. The closest was (container-instance i-0123456789) which has insufficient memory available (required: 1024, available: 256).
```

### The Solution: ECS Capacity Providers with Managed Scaling
When running on EC2:
1. Always bind the cluster to an **Auto Scaling Group Capacity Provider**.
2. Enable **Managed Scaling** (`status: ENABLED`).
3. When the service scheduler needs to scale tasks out, the Capacity Provider emits the `CapacityProviderReservation` metric, instructing the EC2 Auto Scaling Group to launch new host instances *before* task placement fails.

## Practise and verify

Use the [bounded ECS service autoscaling practice](/practices/ecs-service-autoscaling/)
to attach a target-tracking policy to a disposable service, observe metric and
task-count changes, and remove only the policy created for the exercise. The
[ECS EC2 capacity-provider lab](/ecs/ec2-capacity-provider-lab/) demonstrates
the separate infrastructure-capacity and placement layer.
