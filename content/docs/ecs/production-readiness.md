---
title: "Amazon ECS production readiness checklist and operational guide"
description: An exhaustive, production-tested operational checklist for Amazon ECS workloads. Concrete engineering standards across architecture, security, networking, deployment safety, autoscaling, observability, and cost optimization.
sidebar:
  order: 10
  label: "Production Readiness Checklist"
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
    - ecs.operations.production-readiness
    - ecs.concepts.architecture
    - ecs.deploy.rolling-circuit-breaker
  references:
    - title: Amazon ECS best practices guide
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/ecs-best-practices.html
    - title: AWS Well-Architected Framework - Reliability Pillar
      url: https://docs.aws.amazon.com/wellarchitected/latest/reliability-pillar/welcome.html
  known_limitations:
    - Evaluates production standards across ECS on Fargate and EC2. Multi-region failover and Amazon Route 53 Application Recovery Controller (ARC) routing controls are covered in dedicated disaster recovery guides.
---

Taking container workloads from a prototype to production on Amazon ECS requires establishing deterministic guardrails. A production failure is rarely caused by the ECS control plane itself; it is almost always caused by misconfigured health check grace periods, unhandled signals, missing circuit breakers, unbounded memory allocations, or security group loops.

This operational guide provides the production readiness standards required for mission-critical ECS services.

---

## 1. Architecture & Capacity Planning

- [ ] **Multi-AZ Availability**: All production services must specify at least two (preferably three) subnets across distinct Availability Zones in their `awsvpcConfiguration`.
- [ ] **Fargate vs. EC2 Decision Grounding**: Default to AWS Fargate for stateless web applications, HTTP APIs, and queue consumers. Use ECS on EC2 only when requiring GPU hardware, specialized kernel flags, custom daemon sets, or aggressive cost arbitrage on large reserved clusters.
- [ ] **Warm Buffer for EC2 Clusters**: When using EC2 Capacity Providers, set `targetCapacity` to `80%` or `85%` so that sudden scaling events place tasks immediately on warm compute rather than blocking for 2–3 minutes while EC2 instances boot.
- [ ] **Managed Termination Protection**: When running on EC2, ensure `managedTerminationProtection: ENABLED` on the Capacity Provider to prevent Auto Scaling scale-in from terminating instances hosting active production tasks.

---

## 2. Task Sizing & Resource Governance

- [ ] **Explicit Task Sizing**: Always specify task-level `cpu` and `memory` limits. Never launch unbounded tasks that can consume all host memory and trigger uncontrolled Linux kernel OOM kills across neighbor tasks.
- [ ] **Memory Reservation vs. Hard Limit**: On EC2 launch types, always set `memoryReservation` (soft limit) to your expected working set, and `memory` (hard limit) to a safe ceiling (e.g. 1.25x soft limit). See [Task memory sizing](/ecs/task-memory/).
- [ ] **Essential Container Isolation**: Mark application containers as `essential: true`. Mark optional auxiliary containers (such as non-critical metric exporters) as `essential: false` so that an exporter crash does not terminate the entire production task.

---

## 3. Networking & Service Discovery

- [ ] **Strict `awsvpc` Mode**: Use `networkMode: awsvpc` for all services to enforce task-level security group boundaries and enable VPC Flow Logs per task IP.
- [ ] **Least-Privilege Security Groups**:
  - The Application Load Balancer security group allows inbound traffic on port 80/443 from approved CIDRs.
  - The Task security group allows inbound traffic on the container port (e.g. 8080) **strictly from the ALB security group ID**, with all direct public ingress blocked.
- [ ] **Egress Connectivity in Private Subnets**: When launching tasks in private subnets, verify routes to either a NAT Gateway or VPC Endpoints for `ecr.api`, `ecr.dkr`, `logs`, `secretsmanager`, and `s3` (Gateway Endpoint) before deploying.
- [ ] **Cloud Map DNS TTL**: When using AWS Cloud Map service discovery, set Route 53 DNS record TTL to **5–10 seconds** to avoid stale DNS caching when tasks scale or terminate.

---

## 4. IAM & Security Hardening

- [ ] **Distinct Roles**: Strictly separate the **Task Execution Role** (`executionRoleArn` for image pulls, CloudWatch log stream creation, and secret decryption) from the **Task Role** (`taskRoleArn` for application SDK calls to S3, DynamoDB, or SQS).
- [ ] **No Hardcoded Credentials**: Containers must obtain temporary STS credentials dynamically via the link-local endpoint (`http://169.254.170.2$AWS_CONTAINER_CREDENTIALS_RELATIVE_URI`).
- [ ] **Secret Injection**: Never pass sensitive credentials in plain-text `environment` variables. Reference them in the `secrets` block from AWS Secrets Manager or Systems Manager Parameter Store.
- [ ] **Unprivileged User**: Set `"user": "10001:10001"` in the container definition to execute as an unprivileged UID.
- [ ] **Read-Only Root Filesystem**: Configure `"readonlyRootFilesystem": true` to prevent unauthorized disk writes or malicious payload execution, mounting `tmpfs` at `/tmp` for temporary files.

---

## 5. Deployment Safety & Zero-Downtime Releases

- [ ] **Safe Capacity Percentages**: For continuous zero-downtime rolling deployments, configure:
  - `minimumHealthyPercent: 100`
  - `maximumPercent: 200`
- [ ] **Deployment Circuit Breaker with Rollback**: Always enable the deployment circuit breaker with automated rollback:
  ```yaml
  DeploymentCircuitBreaker:
    Enable: true
    Rollback: true
  ```
  If new tasks fail health checks or crash, the circuit breaker automatically halts the rollout and restores the previous stable task revision.
- [ ] **Target Group Deregistration Delay**: Lower the Target Group `deregistration_delay.timeout_seconds` from the default 300 seconds to **15–30 seconds** for web APIs to ensure fast, responsive deployments without dropping active connections.
- [ ] **Container `stopTimeout` and SIGTERM Handling**: Set `stopTimeout` to at least 30 seconds, and ensure the application intercepts `SIGTERM` to complete in-flight transactions and close keep-alive sockets before exiting.
- [ ] **Health Check Grace Period**: If your container has a slow startup (e.g. JVM warm-up or cache pre-warming), set `healthCheckGracePeriodSeconds` (e.g. 60–120s) on the ECS service to prevent the scheduler from killing tasks before they become ready.

---

## 6. Autoscaling & Operational Resilience

- [ ] **Target Tracking Scaling**: Apply target tracking policies on `ECSServiceAverageCPUUtilization` (target: 65–70%) or `ALBRequestCountPerTarget`.
- [ ] **Tuned Cooldowns**:
  - `ScaleOutCooldown`: 60 seconds (allows newly launched tasks to boot and accept traffic).
  - `ScaleInCooldown`: 300 seconds (prevents rapid capacity flapping during temporary traffic dips).
- [ ] **Capacity Boundaries**: Always set a realistic `maxCapacity` on the scalable target to avoid uncontrolled billing surges during DDoS attacks.

---

## 7. Observability & Alarm Standards

- [ ] **Structured JSON Logging**: Configure the `awslogs` log driver with non-blocking mode:
  ```json
  "logConfiguration": {
    "logDriver": "awslogs",
    "options": {
      "awslogs-group": "/ecs/production-api",
      "awslogs-region": "eu-west-2",
      "awslogs-stream-prefix": "api",
      "mode": "non-blocking",
      "max-buffer-size": "4m"
    }
  }
  ```
- [ ] **Container Insights**: Enable Container Insights on the cluster for high-resolution CPU, memory, network, and disk metrics.
- [ ] **Critical CloudWatch Alarms**:
  - **HTTP 5xx Error Rate**: Alarm when ALB 5xx rate exceeds 1% of total requests over 3 minutes.
  - **High CPU / Memory Utilization**: Alarm when utilization exceeds 85% for more than 5 minutes (indicates failed autoscaling or undersized tasks).
  - **Task Crash Loop**: Alarm when task stopped count spikes unexpectedly.

---

## 8. Cost Optimization (FinOps)

- [ ] **Fargate Spot for Stateless Workers**: Use Fargate Spot (or EC2 Spot capacity providers) for asynchronous queue workers and batch processors to achieve up to 70% cost savings.
- [ ] **Rightsizing via Container Insights**: Periodically review P95/P99 memory and CPU utilization in CloudWatch Container Insights to reduce over-provisioned task sizes.
- [ ] **Compute Savings Plans**: Commit to 1-year or 3-year Compute Savings Plans for baseline steady-state Fargate and EC2 compute to unlock 25–40% discounts.
