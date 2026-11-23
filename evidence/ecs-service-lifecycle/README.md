# Evidence: ECS Fargate service lifecycle, deployment circuit breaker, and credential isolation

Measurements for:
- [`content/docs/ecs/deployments.md`](../../content/docs/ecs/deployments.md)
- [`content/docs/ecs/security-iam.md`](../../content/docs/ecs/security-iam.md)
- [`content/docs/ecs/networking.md`](../../content/docs/ecs/networking.md)
- [`content/docs/ecs/autoscaling.md`](../../content/docs/ecs/autoscaling.md)
- [`content/docs/incidents/ecs-circuit-breaker-rollback.mdx`](../../content/docs/incidents/ecs-circuit-breaker-rollback.mdx)

`reproduce-ecs.sh` provisions an isolated VPC, an Application Load Balancer, an ECS cluster on AWS Fargate, an execution role, a task role, and a two-task service behind a target group with HTTP health checks.

It executes four concrete experimental steps:
1. **Initial Deployment & Credential Endpoint Verification**: Launches revision `v1` (two 0.25 vCPU / 512 MiB Fargate tasks across two Availability Zones). Verifies that application code retrieves STS credentials directly from the link-local container credentials endpoint (`169.254.170.2$AWS_CONTAINER_CREDENTIALS_RELATIVE_URI`), isolating the task role from host infrastructure.
2. **Horizontal Scaling**: Scales the service from 2 to 4 tasks, measuring time to target health. (Measured: 49 seconds for Fargate MicroVM and ENI allocation).
3. **Deployment Circuit Breaker & Zero-Downtime Rollback**: Deploys broken revision `v2` (HTTP 500 health check failure). Captures consecutive task failures, verifies continuous HTTP 200 client availability via ALB probes, and records the automated circuit breaker rollback to revision `v1`.
4. **Graceful Connection Draining**: Measures ALB target deregistration and connection draining before task termination.
5. **Automated Cleanup**: Deletes the CloudFormation stack, deregistrates task definitions, removes log groups, and verifies zero billable resources remain.

Cost: about US$0.12 per run.

- `stack.yaml`: CloudFormation template defining the isolated network and ECS resources.
- `reproduce-ecs.sh`: Automated execution script with trap-guaranteed teardown.
- `run-2026-11-23.log`: Complete execution log from AWS `eu-west-2` on 2026-11-23. Account ID masked.
