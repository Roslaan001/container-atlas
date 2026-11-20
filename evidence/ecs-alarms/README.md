# Evidence: alarms and Container Insights on an ECS service

Measurements for [`content/docs/observability/alarms-and-metrics.md`](../../content/docs/observability/alarms-and-metrics.md).

`reproduce-ecs.sh` deploys `stack.yaml` (a VPC with two public subnets, an Application Load Balancer, an ECS cluster
with Container Insights enhanced observability, a two-task Fargate service and three CloudWatch alarms), deploys a
broken revision once with the deployment circuit breaker and once with `minimumHealthyPercent` 0, probes the site
every 2 seconds throughout, then prints the alarm history and Container Insights metrics and deletes everything.
Cost: about US$0.10 per run. If it's interrupted hard, delete the stack `atlas-ecs-alarms`, the log group
`/aws/ecs/containerinsights/atlas-alarms/performance` and ACTIVE task definitions named `atlas-alarms-web`.

- `run1-2026-11-20.log`: the first run. Release 1 completed; release 2 was refused by ECS (Availability Zone
  rebalancing), which stopped the script. The account ID is masked.
- `run2-2026-11-20.log`: the second run, with release 2 fixed. Its alarm-history step used an option that doesn't
  exist and stopped the script; the script is fixed now. Masking in this log replaced every 12-digit run, so ECS
  deployment IDs in it are partly altered too.
- `after-run2.txt`: the alarm history and Container Insights metrics for the second run, read from CloudWatch after
  the stack was deleted.
