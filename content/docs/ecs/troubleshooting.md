---
title: "Amazon ECS troubleshooting playbook: Diagnostic workflows for services and tasks"
description: A systematic diagnostic playbook for troubleshooting Amazon ECS tasks and services. How to decode task stopped reasons and exit codes, investigate service events, verify load balancer target health, and query CloudWatch logs.
sidebar:
  order: 9
  label: "Troubleshooting Playbook"
atlas:
  type: lesson
  status: locally-tested
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-23
  level: advanced
  environment: local
  services: [ECS, Fargate]
  tested_with:
    - AWS CLI 2.41.2
    - Amazon ECS API 2014-11-13
  competencies:
    - ecs.diagnose.playbook
    - ecs.diagnose.stopped-task
    - ecs.diagnose.health-checks
    - ecs.diagnose.image-pull
    - observability.logs.find
  references:
    - title: Amazon ECS task stop codes
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task-stopped-codes.html
    - title: Amazon ECS service event messages
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/service-event-messages.html
    - title: Troubleshooting Amazon ECS task definitions
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/troubleshooting-task-defs.html
  known_limitations:
    - Focuses on command-line diagnostics and runtime error decoding. Deep memory profiling and heap dumps are covered in companion observability practices.
---

When an ECS task crashes, refuses to start, or an ECS service fails to reach steady state, guessing causes wasted hours.

Amazon ECS provides an explicit, deterministic diagnostic trail. Every failure leaves evidence at one of four layers:
1. **Service Events**: The scheduler's decisions, placement errors, and circuit breaker actions.
2. **Task Metadata**: The task's `stopCode` and `stoppedReason`.
3. **Container Metadata**: The container's `exitCode` and `reason`.
4. **Target Group Health**: The load balancer's reason codes for unhealthy targets.

---

## 1. The Systematic 5-Step Diagnostic Workflow

```text
Step 1: Check ECS Service Events
aws ecs describe-services --cluster <c> --services <s> --query 'services[0].events[:5]'
   │
   ├── Did a deployment fail or is placement blocked? ──► Read Service Event Table
   └── Tasks are crashing or failing health checks?
         │
         ▼
Step 2: Find Stopped Tasks
aws ecs list-tasks --cluster <c> --service-name <s> --desired-status STOPPED
         │
         ▼
Step 3: Inspect Task stopCode and stoppedReason
aws ecs describe-tasks --cluster <c> --tasks <task-id> \
  --query 'tasks[0].[stopCode,stoppedReason,containers[0].[exitCode,reason]]'
         │
         ├── Did task fail BEFORE container code ran? (stopCode: TaskFailedToStart)
         │     └── Check Task Execution Role, image pull, or secret injection
         └── Did container code crash AFTER start? (stopCode: EssentialContainerExited)
               │
               ▼
Step 4: Decode Container Exit Code
Check Linux exit code table (137 = OOM, 139 = Segfault, 1 = Application Crash)
         │
         ▼
Step 5: Query Application Logs in CloudWatch
aws logs tail /ecs/my-app --since 15m --filter-pattern "ERROR"
```

---

## 2. Common Task Stop Codes and Stopped Reasons

| `stopCode` | `stoppedReason` Example | Root Cause | Immediate Fix |
|---|---|---|---|
| **`TaskFailedToStart`** | `CannotPullContainerError: ref pull has been negated: 403 Forbidden` | The Task Execution Role lacks permissions to pull from private ECR, or ECR authorization token expired. | Attach `AmazonECSTaskExecutionRolePolicy` to `executionRoleArn`. |
| **`TaskFailedToStart`** | `CannotPullContainerError: ... i/o timeout` | Fargate task launched in private subnet without a route to a NAT Gateway or ECR VPC Endpoints. | Add a NAT Gateway route to the subnet route table, or configure Interface Endpoints for `ecr.api` and `ecr.dkr` + S3 Gateway Endpoint. |
| **`TaskFailedToStart`** | `ResourceInitializationError: unable to pull secrets or registry auth: access denied` | Task Execution Role lacks `secretsmanager:GetSecretValue` or `kms:Decrypt` permissions on the secret's KMS key. | Update Execution Role IAM policy with `secretsmanager:GetSecretValue` and KMS key policy. |
| **`EssentialContainerExited`** | `Essential container in task exited with code 137` | **Out of Memory (OOM)**. The container exceeded its hard memory limit and was killed by the Linux kernel OOM killer. | Increase container/task memory in the task definition. See [sizing task memory](/ecs/task-memory/). |
| **`EssentialContainerExited`** | `Essential container in task exited with code 1` | Application uncaught exception, runtime syntax error, or missing required environment variable. | Check container logs in CloudWatch Logs (`aws logs tail /ecs/...`). |
| **`ServiceSchedulerInitiated`** | `Task stopped by service scheduler for replacement` | Normal rolling update, scale-in event, or Availability Zone rebalancing. | Expected behavior during deployments. |

---

## 3. Container Exit Code Decoding Matrix

Linux container exit codes follow POSIX conventions. When a container is killed by a signal, its exit code is `128 + SignalNumber`:

| Exit Code | Signal / Name | Meaning in ECS | Troubleshooting Action |
|---|---|---|---|
| **`0`** | `SUCCESS` | Process completed and returned cleanly. | If an essential web container exits with 0, check your Dockerfile `CMD` or entrypoint: web servers must run in the foreground, not background daemon mode (`daemon off;`). |
| **`1`** | `ERROR` | General application error or unhandled exception. | Inspect application stack trace in CloudWatch Logs. |
| **`137`** | $128 + 9$ (`SIGKILL`) | **OOM Killer**. Either Linux kernel killed container due to memory limits, or ECS killed it after `stopTimeout` expired. | Run `describe-tasks` and check `containers[0].reason`. If `OutOfMemory: Container killed due to memory usage`, raise memory limit. |
| **`139`** | $128 + 11$ (`SIGSEGV`) | **Segmentation fault**. Memory corruption or binary compiled for wrong CPU architecture. | Verify `runtimePlatform` matches image architecture (e.g. `ARM64` vs `X86_64`). |
| **`143`** | $128 + 15$ (`SIGTERM`) | Normal graceful shutdown signal from ECS scheduler during deployment or scale-in. | Verify application handles SIGTERM cleanly and finishes database transactions. |

---

## 4. Load Balancer Target Health Reason Codes

When an ECS service never stabilizes (`(service web) (task xxx) failed container health checks`), inspect the Target Group:

```bash
aws elbv2 describe-target-health \
  --target-group-arn arn:aws:elasticloadbalancing:...:targetgroup/my-tg/... \
  --output table
```

| Reason Code | Technical Meaning | Investigation & Fix |
|---|---|---|
| **`Target.ResponseCodeMismatch`** | Container answered HTTP health check, but returned status code other than 200 (e.g. HTTP 500 or 404). | Check what URL path the target group checks (`HealthCheckPath`). If application serves health at `/healthz`, update target group path from `/` to `/healthz`. |
| **`Target.Timeout`** | Load balancer sent SYN packet but received no ACK before timeout. | The Task Security Group is blocking inbound traffic on the container port. Ensure Task SG allows TCP from ALB SG. |
| **`Target.FailedHealthChecks`** | Application crashed during health check evaluation, or failed internal container health check script. | Check container logs around the timestamp of the health check. |
| **`Target.DeregistrationInProgress`** | Task is in graceful connection draining period before termination. | Normal behavior during deployments or scale-in. |

---

## 5. Ready-to-Use AWS CLI Diagnostic Recipes

### 1. Show the Last 5 Service Events in Real Time
```bash
aws ecs describe-services \
  --cluster my-cluster \
  --services my-service \
  --query 'services[0].events[:5].[createdAt,message]' \
  --output text
```

### 2. Find the Exact Stopped Reason of the Most Recent Failed Task
```bash
TASK_ARN=$(aws ecs list-tasks --cluster my-cluster --service-name my-service --desired-status STOPPED --query 'taskArns[0]' --output text)
aws ecs describe-tasks \
  --cluster my-cluster \
  --tasks "$TASK_ARN" \
  --query 'tasks[0].[taskArn,stopCode,stoppedReason,containers[0].[name,exitCode,reason]]' \
  --output json
```

### 3. Check All Target Health States for an ECS Service
```bash
TG_ARN=$(aws ecs describe-services --cluster my-cluster --services my-service --query 'services[0].loadBalancers[0].targetGroupArn' --output text)
aws elbv2 describe-target-health \
  --target-group-arn "$TG_ARN" \
  --query 'TargetHealthDescriptions[].[Target.Id,Target.Port,TargetHealth.State,TargetHealth.Reason]' \
  --output table
```
