---
title: "Amazon ECS deployment strategies: Rolling updates, circuit breakers, and blue/green"
description: A practical guide to deploying applications safely on Amazon ECS. Calculating minimumHealthyPercent and maximumPercent capacity bounds, deployment circuit breakers with automated rollback, and CodeDeploy blue/green traffic shifting.
sidebar:
  order: 5
  label: "Deployments & Circuit Breakers"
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
    - ecs.deploy.rolling-circuit-breaker
    - ecs.deploy.graceful-shutdown
  references:
    - title: Amazon ECS deployment types
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/deployment-types.html
    - title: Amazon ECS deployment circuit breaker
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/deployment-circuit-breaker.html
    - title: Blue/green deployments with CodeDeploy
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/deployment-type-bluegreen.html
  known_limitations:
    - Covers rolling update algorithms, circuit breaker failure thresholds, and blue/green patterns. Canary metric analysis with CloudWatch alarms is cross-referenced in companion observability lessons.
---

Deploying updates to production containers without dropping in-flight user requests requires understanding how Amazon ECS reconciles desired task revisions against load balancer health checks.

Amazon ECS supports three deployment controllers:
1. **ECS Rolling Update**: Native rolling task replacement governed by capacity boundaries and deployment circuit breakers.
2. **CodeDeploy Blue/Green**: Shifts live production traffic from an old target group to a new target group with linear, canary, or all-at-once policies.
3. **External Deployment Controller**: Controlled via custom CI/CD pipelines (such as ArgoCD or bespoke automation).

---

## 1. Rolling Update Capacity Math: `minimumHealthyPercent` vs. `maximumPercent`

During a rolling deployment, the ECS Service Scheduler uses two percentage parameters based on your service's `desiredCount` to determine how many tasks can be launched and stopped concurrently:

```text
Capacity Boundaries (Desired Count = 4):
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Standard Zero-Downtime (Min: 100%, Max: 200%):
  Start: [v1] [v1] [v1] [v1]                     (4 healthy)
  Step 1: [v1] [v1] [v1] [v1] + [v2] [v2] [v2] [v2] (8 running - 200% ceiling)
  Step 2: v2 targets pass health checks
  Step 3: Drain & terminate v1 tasks
  End:   [v2] [v2] [v2] [v2]                     (4 healthy)

Resource-Constrained (Min: 50%, Max: 100%):
  Start: [v1] [v1] [v1] [v1]                     (4 healthy)
  Step 1: Terminate 2 x v1 tasks (drops to 50% floor: 2 tasks)
  Step 2: Launch 2 x v2 tasks (4 total tasks - 100% ceiling)
  Step 3: v2 tasks become healthy
  Step 4: Terminate remaining 2 x v1 tasks and launch final 2 x v2 tasks
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
```

### Common Capacity Formulas:

| Strategy | `minimumHealthyPercent` | `maximumPercent` | Behavior / Trade-offs |
|---|---|---|---|
| **Standard (Recommended)** | `100%` | `200%` | **Zero downtime**. New tasks are launched first, tested by the ALB, and only after passing health checks are old tasks terminated. Requires spare cluster compute capacity. |
| **Constrained / Single-Instance** | `50%` | `100%` | Reduces service capacity to 50% temporarily to make room on constrained EC2 hosts without adding new instances. |
| **Strict Single Task (`desired=1`)** | `100%` | `200%` | Launches second task (`max=2`), waits for ALB healthy, then stops old task (`min=1`). True zero-downtime for single-task services. |
| **Cold Replacement (`desired=1`)** | `0%` | `100%` | Stops the running task completely before launching the new revision. **Incurs downtime**. Used when tasks cannot run concurrently (e.g. exclusive database locks). |

---

## 2. The ECS Deployment Circuit Breaker and Automated Rollback

Before the deployment circuit breaker, if you deployed a bad task revision (e.g. invalid container entrypoint, missing environment variable, or crashing health check), the ECS scheduler would get trapped in an endless loop: launching failing tasks, watching them crash, and launching more tasks indefinitely.

The **Deployment Circuit Breaker** monitors task launch and health check failures in real time.

```text
1. Trigger Deployment (Revision v2)
         │
         ▼
2. Scheduler launches v2 tasks
         │
         ▼
3. Tasks fail health check / crash
         │
         ▼
4. Does failure count exceed threshold?
   (Calculated dynamically: Minimum 3, Maximum 200)
         │
         ├── NO  ──► Try launching replacement task
         └── YES ──► >>> TRIP CIRCUIT BREAKER <<<
                       │
                       ▼
             Is rollback enabled? (rollback: true)
                       │
                       ├── YES ──► Automatically roll back to Revision v1
                       │           (Old stable tasks remain uninterrupted!)
                       └── NO  ──► Stop deployment; leave failed tasks stopped
```

### Threshold Calculation
The circuit breaker dynamically sets the failure threshold based on the service's `desiredCount`:
```text
Threshold = min(200, max(3, round(0.5 * desiredCount) + 1))
```
For example:
- A service with `desiredCount: 2` has a threshold of **3 failures**.
- A service with `desiredCount: 10` has a threshold of **6 failures**.

### Enabling Circuit Breaker with Rollback
In your CloudFormation or Terraform configuration:
```yaml
DeploymentConfiguration:
  MinimumHealthyPercent: 100
  MaximumPercent: 200
  DeploymentCircuitBreaker:
    Enable: true
    Rollback: true
```

### Service Event Evidence during a Rollback:
```text
(service web) has started 2 tasks: (task 5678abcd) (task 1234ef01).
(service web) (task 5678abcd) failed container health checks.
(service web) deployment circuit breaker has detected that a deployment failed.
(service web) has reached a steady state after deployment was rolled back by deployment circuit breaker.
```

---

## 3. Graceful Draining: The Handshake between ALB, ECS, and Your Application

When an old task is replaced during a rolling update, terminating it abruptly drops in-flight HTTP requests, resulting in HTTP 502/504 errors for active clients.

To achieve clean zero-downtime replacements, configure the **Graceful Draining Handshake**:

```text
1. ECS Scheduler decides to stop Task A
         │
         ▼
2. Target Group Deregistration Delay starts (e.g. 15s)
   • ALB stops routing NEW requests to Task A
   • Existing in-flight requests on Task A are allowed to complete
         │
         ▼ (After deregistration delay finishes)
3. ECS sends SIGTERM to the container process
         │
         ▼
4. Task stopTimeout timer starts (default: 30s)
   • Application intercepts SIGTERM
   • Closes HTTP listening socket
   • Finishes ongoing database transactions
   • Flushes telemetry buffers
   • Exits cleanly with code 0
         │
         ▼ (If container has not exited before stopTimeout)
5. ECS sends SIGKILL (Forced hard termination)
```

### Key Configuration Directives:
1. **Target Group Deregistration Delay**:
   Set `deregistration_delay.timeout_seconds` in the Target Group:
   ```yaml
   TargetGroupAttributes:
     - Key: deregistration_delay.timeout_seconds
       Value: '15'
   ```
2. **Container `stopTimeout`**:
   Set `stopTimeout` in the container definition (maximum 120s):
   ```json
   {
     "name": "web",
     "stopTimeout": 30
   }
   ```
3. **Application Signal Handling**:
   Ensure your application code catches `SIGTERM` rather than ignoring it or exiting instantly.

---

## 4. Blue/Green Deployments with AWS CodeDeploy

For mission-critical applications that require canary evaluation, synthetic smoke testing before routing production traffic, or instant one-click rollback:

```text
┌─────────────────┐
│ Production ALB  │
└────────┬────────┘
         │
         ├───────────────────────────┐
         │ Port 443 (Production)     │ Port 8443 (Test / Staging)
         ▼                           ▼
┌─────────────────┐         ┌─────────────────┐
│ Target Group 1  │         │ Target Group 2  │
│  (Active: v1)   │         │ (Candidate: v2) │
└────────┬────────┘         └────────┬────────┘
         │                           │
         ▼                           ▼
┌─────────────────┐         ┌─────────────────┐
│ Tasks (v1)      │         │ Tasks (v2)      │
└─────────────────┘         └─────────────────┘
```

1. **Test Traffic Phase**: CodeDeploy provisions the new revision (v2) behind an isolated **Test Listener** (e.g. port 8443).
2. **Automated Validation**: Automated synthetic tests execute against the test listener.
3. **Traffic Shifting**: CodeDeploy shifts production traffic from Target Group 1 to Target Group 2 based on your chosen routing strategy:
   - `CodeDeployDefault.ECSCanary10Percent5Minutes`: Shifts 10% of traffic, waits 5 minutes while monitoring CloudWatch alarms, then shifts the remaining 90%.
   - `CodeDeployDefault.ECSLinear10PercentEvery1Minutes`: Shifts 10% each minute over 10 minutes.
   - `CodeDeployDefault.ECSAllAtOnce`: Instantaneous flip.
4. **Automated Rollback**: If CloudWatch alarms fire during the traffic shifting period, CodeDeploy instantly shifts 100% of traffic back to Target Group 1 with zero user disruption.
