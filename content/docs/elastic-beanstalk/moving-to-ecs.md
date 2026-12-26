---
title: Moving from Elastic Beanstalk to Amazon ECS
description: What each Elastic Beanstalk setting becomes on Amazon ECS, what you gain and lose, and how to move a containerized environment with a controlled traffic shift.
sidebar:
  order: 3
  label: Moving to ECS
atlas:
  type: lesson
  services: [Elastic Beanstalk, ECS, Fargate]
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: advanced
  environment: conceptual
  competencies:
    - elastic-beanstalk.migrate.to-ecs
    - security.iam.workload-roles
    - finops.compare.cost-shape
  references:
    - title: Elastic Beanstalk general options for all environments
      url: https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/command-options-general.html
    - title: Elastic Beanstalk deployment policies and settings
      url: https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/using-features.rolling-version-deploy.html
    - title: Amazon ECS Express Mode overview
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/express-service-overview.html
    - title: Amazon ECS task IAM role
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task-iam-roles.html
    - title: Amazon ECS task execution IAM role
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task_execution_IAM_role.html
    - title: How the Amazon ECS deployment circuit breaker detects failures
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/deployment-circuit-breaker.html
    - title: Automatically scale your Amazon ECS service
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/service-auto-scaling.html
    - title: Weighted routing in Amazon Route 53
      url: https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/routing-policy-weighted.html
  known_limitations:
    - This is a planning guide. The mapping comes from the AWS documentation above; the measured comparison comes from our three labs. We haven't migrated a real environment end to end for this page.
---

Elastic Beanstalk and Amazon ECS can run the same container image, so moving is mostly a matter of **translating settings** and **cutting traffic over safely**. This page maps the settings, shows what our labs measured on each side, and lays out a migration designed to reduce traffic interruption.

## Should you move?

Move when you've outgrown what Beanstalk decides for you: you want to choose the deployment strategy, run several services behind one load balancer, use Fargate instead of managing instances, or standardise on the ECS tooling your other teams use.

Don't move just because Beanstalk is old. A Standard environment with sensible deployment settings is cheap and simple, and a migration has its own costs and risks.

## What we measured on each side

All three were measured in eu-west-2 on 2026-11-19 and 2026-11-20 with a small container and two replicas (one task on ECS Express Mode).

| | [Beanstalk Standard](/elastic-beanstalk/standard-first-environment/) | [Beanstalk Cluster](/elastic-beanstalk/cluster-first-environment/) | [ECS Express Mode](/ecs/express-first-deployment/) |
|---|---|---|---|
| First environment or service ready | About 3 min | About 12–15 min | About 4 min |
| Running cost in our test | About US$0.07/h | About US$0.36/h, plus about 3 h after the last environment is gone | About US$0.06/h |
| HTTPS out of the box | No | Yes | Yes |
| Default deployment | All at once (~19 s of 502s on a healthy release) | Rolling (0 failed requests in our runs) | Canary, 5% then the rest (0 failed requests, about 9 min) |
| Broken release, default settings | Reported success; 92 of 98 requests failed; no rollback | Rolled back after 12 min; 0 failed requests | Not tested |
| Broken release, safer settings | Immutable: failed after 14 min; 0 of 470 requests failed | Readiness probe: rolled back after 11 min; 0 failed requests | |

## Setting by setting

| On Elastic Beanstalk | On Amazon ECS | Notes |
|---|---|---|
| **Application version** (a source bundle or image) | A **task definition revision** that names the image | Pin the image by digest in both. |
| **Environment** | A **service** in a cluster | A cluster can hold many services; there's no fixed cost for an ECS cluster itself. |
| **Platform** (for example "Amazon Linux 2023 running Docker") | **Fargate** (no OS to patch) or EC2 capacity you manage | On Fargate the platform question disappears; on EC2 you own the AMI. |
| `Dockerrun.aws.json` `Ports` / Cluster `service-port` | `containerPort` in the task definition, and the target group's port | Keep the app reading `$PORT` if you set it, or fix the port in both places. |
| Environment properties (`aws:elasticbeanstalk:application:environment`) | `environment` in the task definition; `secrets` from Secrets Manager or Parameter Store | Don't copy secrets into plain environment variables during the move. |
| **Instance profile** (what the app can call) | **Task role** | Scope it to the one service, not every instance. |
| Pulling the image (instance profile's ECR access) | **Task execution role** | A separate role: it pulls the image and writes logs. |
| **Service role** | ECS service-linked role (and, for Express Mode, an infrastructure role) | ECS creates the service-linked role for you. |
| Instance type, `MinSize` / `MaxSize` | Task `cpu` and `memory`; service `desiredCount`; Application Auto Scaling | Size the task, not the instance. |
| Scaling triggers | Target tracking on CPU, memory or request count | |
| Load balancer and `HealthCheckPath` | Target group health check | ECS Express Mode defaults its health check path to `/ping`. Set it to a path your app answers. |
| **Deployment policy**: All at once, Rolling, Immutable | **Rolling** (`minimumHealthyPercent`, `maximumPercent`), **blue/green** or **canary**, with the **deployment circuit breaker** for automatic rollback | There's no "all at once" equivalent unless you set `minimumHealthyPercent` to 0. Turn the circuit breaker on. |
| Enhanced health | Service events, target health, CloudWatch metrics (Container Insights) | |
| Logs streamed to CloudWatch | `awslogs` log driver, one log group per service | Set a retention period. |
| `xxx.elasticbeanstalk.com` CNAME | The load balancer's DNS name, or your own domain | Your users should already be on your own domain; if not, fix that first. |
| `.ebextensions` and `.platform` hooks | Nothing equivalent | Move setup into the image, the task definition or infrastructure as code. This is often the biggest part of a real migration. |

## A migration with a controlled traffic shift

1. **Inventory the environment.** Export its settings with `aws elasticbeanstalk describe-configuration-settings`, and list everything in `.ebextensions`, `.platform` and environment properties. Anything you can't map yet is the real work.
2. **Build the ECS side next to it.** The same image digest, the same environment variables (secrets via `secrets`), a task role with only what the app needs, a target group health check on a path that proves the app works, and the circuit breaker turned on.
3. **Test it directly** on the new load balancer's address, including a deliberately broken release, to see that a bad deploy rolls back.
4. **Shift traffic gradually.** With your domain in Route 53, use **weighted records**: send 5–10% to ECS, watch errors and latency, then increase. Keep the TTL short during the move.
5. **Keep Beanstalk running** until the ECS side has handled full traffic for long enough to trust it. Rolling back is just changing the weights.
6. **Remove the Beanstalk environment** last. For a Cluster environment, remember that its EKS cluster is kept, and charged, for about three hours after termination.

## What you gain and what you lose

| You gain | You lose |
|---|---|
| Choice of deployment strategy, and automatic rollback you control | A single place that bundles instances, load balancer, scaling and health |
| Fargate: no instances or AMIs to patch | Beanstalk's managed platform updates (on Fargate there's less to update) |
| Several services behind one load balancer, per-service roles | `.ebextensions`-style instance customisation |
| The same tooling as the rest of your ECS estate | A familiar console for teams that only know Beanstalk |
