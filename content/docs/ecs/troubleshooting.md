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
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/stopped-task-error-codes.html
    - title: Amazon ECS service event messages
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/service-event-messages.html
    - title: Troubleshooting Amazon ECS task definitions
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/troubleshooting.html
  known_limitations:
    - Focuses on command-line diagnostics and runtime error decoding. It does not teach heap profiling or memory dumps; use language-runtime-specific profiling documentation for those techniques.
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

## 6. Investigate an image-pull failure in your AWS account

Use this read-only drill on an ECS service with a task that recently failed to start. It adds no AWS resources. If the service is healthy, compare your results with the [three-service image-pull incident](/incidents/image-pull-failures/) and the [ECR KMS incident](/incidents/ecr-kms-pull-denied/).

Set the cluster and service, then capture the most recent stopped task:

```bash
CLUSTER=my-cluster
SERVICE=my-service
TASK_ARN=$(aws ecs list-tasks --cluster "$CLUSTER" --service-name "$SERVICE" \
  --desired-status STOPPED --max-results 1 --query 'taskArns[0]' --output text)
if [[ -z "$TASK_ARN" || "$TASK_ARN" == "None" ]]; then
  echo "No stopped task found. Inspect the service events or compare with the linked incidents."
else
  aws ecs describe-tasks --cluster "$CLUSTER" --tasks "$TASK_ARN" \
    --query 'tasks[0].[taskArn,stopCode,stoppedReason,taskDefinitionArn,containers[*].[name,image,reason]]' \
    --output json
fi
```

If no stopped task is returned, there is no task ARN for the `describe-tasks` commands below. Use the service events to identify the failed task, or compare with the linked incidents; continue this drill when you have a stopped task ARN. For a stopped task, save the exact image URI, stop code, and stopped reason before changing anything. `TaskFailedToStart` means application code did not run; a container exit after startup needs a different investigation.

Read the task definition to identify the pull identity and exact image reference:

```bash
TASK_DEF=$(aws ecs describe-tasks --cluster "$CLUSTER" --tasks "$TASK_ARN" \
  --query 'tasks[0].taskDefinitionArn' --output text)
aws ecs describe-task-definition --task-definition "$TASK_DEF" \
  --query 'taskDefinition.{executionRoleArn:executionRoleArn,taskRoleArn:taskRoleArn,images:containerDefinitions[*].[name,image]}' \
  --output json
```

For ECS, the **task execution role** is used to pull private ECR images before the application starts. The **task role** supplies credentials to application code after it starts. Check the execution role and repository policy when the stopped reason names `ecr:GetAuthorizationToken`, `ecr:BatchGetImage`, or an ECR layer action; do not grant image-pull permissions to the application task role as a substitute.

Use the first matching symptom to choose a single gate to investigate:

| Evidence in the stopped reason | Check in AWS | Likely failing gate |
|---|---|---|
| `StatusCode: 0`, `i/o timeout`, or repeated connection attempts | The task's subnet route, security group egress, network ACL, and any required ECR interface endpoints (`ecr.api` and `ecr.dkr`) plus S3 access for image layers. Task ENI and subnet IDs are in `attachments[].details` from `describe-tasks`. | Network path |
| `AccessDeniedException` naming an `ecr:` action | The task definition's `executionRoleArn`, its identity policies, and the ECR repository policy, especially for cross-account pulls. | Registry authorization |
| `manifest unknown`, `not found`, or an unresolved tag/digest | The full registry hostname, account, Region, repository, and image tag or digest. List the repository's published images with `aws ecr describe-images`. | Image reference |
| `kms:Decrypt` or a KMS key ARN | The repository's `encryptionConfiguration`, the task execution role's permissions, and the customer-managed key policy. For cross-account use, both accounts must allow the required access. | Repository encryption |

To inspect the task's network attachment, run:

```bash
aws ecs describe-tasks --cluster "$CLUSTER" --tasks "$TASK_ARN" \
  --query 'tasks[0].attachments[?type==`ElasticNetworkInterface`].details' --output json
```

For a private ECR image, confirm that the task can reach the ECR API and registry and download layers from S3. A private subnet needs working egress through NAT or the appropriate VPC endpoints and routes. An ECR endpoint alone does not provide access to image layers in S3.

Change only the gate supported by the evidence, then verify the next task attempt from service events and a new task description. A healthy replacement task confirms recovery; a successful developer-side `docker pull` alone does not, because ECS uses the task execution role and the task's network path.

For reference, see [ECS task execution roles](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task_execution_IAM_role.html), [ECR VPC endpoints](https://docs.aws.amazon.com/AmazonECR/latest/userguide/vpc-endpoints.html), and [ECR encryption at rest](https://docs.aws.amazon.com/AmazonECR/latest/userguide/encryption-at-rest.html).
