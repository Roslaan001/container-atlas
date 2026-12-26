---
title: Task definitions, tasks, services and clusters
description: The four ECS building blocks, what each one is for, and which one to change when you want something to be different.
sidebar:
  order: 1
atlas:
  type: concept
  services: [ECS, Fargate]
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: beginner
  environment: conceptual
  competencies:
    - ecs.concepts.task-definition
  references:
    - title: Amazon ECS task definitions
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task_definitions.html
    - title: Amazon ECS services
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/ecs_services.html
    - title: Amazon ECS clusters
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/clusters.html
    - title: Amazon ECS task IAM role
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task-iam-roles.html
    - title: Amazon ECS task execution IAM role
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task_execution_IAM_role.html
    - title: Container restart policies
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/container-restart-policy.html
    - title: ECS deployment circuit breaker
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/deployment-circuit-breaker.html
    - title: Architect for AWS Fargate for Amazon ECS
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/AWS_Fargate.html
    - title: Architect for Amazon ECS Managed Instances
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/ManagedInstances.html
  known_limitations:
    - Conceptual page. The behaviour it describes is exercised in the linked lab and incidents, which were run in AWS.
    - The circuit breaker behaviour in "Check yourself" was observed on Fargate in eu-west-2 with the circuit breaker enabled and no earlier deployment to roll back to.
---

Almost every ECS question comes down to four objects. If you know which one owns a setting, you know where to look when something is wrong and what to change when you want something different.

## The four building blocks

| Object | What it is | Analogy |
|---|---|---|
| **Task definition** | A versioned blueprint: which images to run, how much CPU and memory, which IAM roles, which network mode, where logs go. | A recipe |
| **Task** | One instance of a task definition, with one or more containers placed together. In `awsvpc` mode, those containers share the task’s network interface. | A dish made from the recipe |
| **Service** | A controller that maintains the tasks for a long-running workload and rolls out new versions. It can register tasks with a load balancer. | A kitchen that keeps *N* dishes on the counter at all times |
| **Cluster** | A named grouping of tasks and services, plus the capacity they run on. | The kitchen building |

### Task definition

A task definition is a JSON document registered under a **family** name. Each registration creates a new, immutable **revision**: `orders-api:1`, `orders-api:2`, and so on. You never edit a revision. You register a new one and point things at it.

It owns, among other things:

- the **containers**: image, command, environment variables, secrets, port mappings, health check, `essential` flag, `stopTimeout`,
- the **task size**: CPU and memory (required on Fargate),
- the **CPU architecture** (`runtimePlatform`), which defaults to `X86_64`. See [exec format error](/incidents/exec-format-error/),
- two **IAM roles** that are easy to confuse (below),
- the **network mode**: `awsvpc` gives each task its own network interface and VPC IP address, and it is the only mode on Fargate.

### Task

A task is what actually runs. It can be started two ways:

- **as a one-off** with `RunTask`: a batch job, a database migration, a script. If the task stops, ECS does not launch a replacement for that one-off run.
- **by a service**, which starts and replaces tasks to keep the desired count.

By default, if an **essential** container stops, ECS stops the rest of the task. A configured container restart policy can restart an eligible container within the same task. To diagnose a stopped task, start with `stopCode` and `stoppedReason`, then check any `exitCode` and `reason` reported for individual containers. See the [exit code 137 incident](/incidents/exit-code-137/) and the [image pull incident](/incidents/image-pull-failures/).

### Service

A service turns tasks into something long-lived. It:

- maintains the **desired count** for a replica service by replacing stopped tasks, including ones that exited with code 0,
- performs **deployments** when you change the task definition or configuration, using one of the strategies ECS supports: rolling update, blue/green, linear or canary,
- can fail an ECS rolling deployment with the **deployment circuit breaker**, and roll back when configured and an earlier completed deployment is available,
- can register tasks with **load balancer target groups** and use their health checks,
- scales the desired count with **Application Auto Scaling**.

### Cluster and capacity

A cluster groups services and tasks. The interesting question is **what the tasks run on**:

| Capacity | You manage | Typical fit |
|---|---|---|
| **AWS Fargate** | Task configuration and sizing. AWS manages the hosts and isolates each task. | Services and jobs that fit Fargate’s supported configurations. |
| **Amazon ECS Managed Instances** | Instance requirements. AWS provisions, patches and replaces the EC2 instances. | When you need EC2 features such as specific instance types without operating the instances yourself. |
| **EC2 instances you manage** (Auto Scaling group capacity provider) | The instances, their AMI, patching and scaling. | Full control, or existing investment in EC2 operations. |

## The two roles

| | Task execution role | Task role |
|---|---|---|
| **Used by** | The ECS container or Fargate agent | Your application code, while it runs |
| **For** | Pulling private ECR images on Fargate or ECS Managed Instances, sending configured logs to CloudWatch, and fetching secrets referenced in the task definition | Calling AWS APIs: reading from S3, writing to DynamoDB, and so on |
| **When it's wrong** | Startup may fail with an image-pull or resource-initialization error. See [image pull failures](/incidents/image-pull-failures/). | Your code starts, then gets `AccessDenied` errors in its own logs |

## Which one do I change?

| I want to… | Change the… |
|---|---|
| deploy a new image version | **task definition** (register a new revision), then update the **service** to use it |
| give the app more memory | **task definition** (task size and maybe container limits), then update the **service** |
| run more copies | **service** (desired count, or its auto scaling limits) |
| let the app read from S3 | **task role** referenced by the task definition |
| fix "cannot pull image" | **pull identity** for the launch type, **network path**, or **image reference** in the task definition |
| run a one-time migration | nothing permanent: **RunTask** with the task definition, perhaps with a command override |
| move from x86 to Graviton | **task definition** (`runtimePlatform.cpuArchitecture: ARM64`), with an image built for `linux/arm64` and capacity that supports it |

## Check yourself

<details>
<summary>A teammate edits the container image in the console and "saves the task definition". Running tasks don't change. Why not?</summary>

Saving created a **new revision**. Existing tasks keep running the revision they were started from, and the service keeps using whichever revision it is configured with. The service has to be updated to the new revision, which starts a deployment.

</details>

<details>
<summary>A nightly script is deployed as an ECS service. It runs, prints "done" and exits with code 0. A minute later it runs again, a few times, and then the service shows 0 of 1 tasks running and a failed deployment. What's going on?</summary>

A service's job is to keep tasks running, so it replaced the task that stopped, even though it finished successfully. When we reproduced this on Fargate, the service started a new task about every 50 seconds. After repeated task exits hit the **deployment circuit breaker** failure threshold (four stopped tasks recorded in the incident), the circuit breaker marked the deployment `FAILED` with the reason "tasks failed to start" (even though they had started and succeeded) and the service stopped launching tasks. Schedule a standalone task with Amazon EventBridge Scheduler for a job that should run and finish. See [Container exits immediately](/incidents/container-exits-immediately/).

</details>

## Try it

- [Lab: your first deployment with ECS Express Mode](/ecs/express-first-deployment/) uses CloudFormation to create the cluster, and Express Mode creates the task definition and service. Inspect them and the running task with `aws ecs describe-clusters`, `describe-task-definition`, `describe-services`, and `describe-tasks`.
