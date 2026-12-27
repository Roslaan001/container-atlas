# Container Atlas capstone: ECS Fargate project record

**Assessment:** self-assessed using the live temporary ECS release, prior isolated scaling evidence, and service documentation. The capstone is a project brief; this record separates observations on the selected ECS route from evidence produced by a different scaling practice. Account IDs and live public endpoints are intentionally omitted.

## Workload and service choice

The workload is a small, continuously running HTTP web service with one container listening on port 80. It needs a stable endpoint, rolling image release, and an operator-visible health signal. No durable local state or specialized orchestration requirement was identified. Cost is constrained; the operator is comfortable with ECS but does not need Kubernetes APIs.

| Option | Fit for this workload | What would change the choice |
|---|---|---|
| ECS on Fargate (selected) | Long-running HTTP service with ECS-managed task placement, a small task definition and ALB health checks. Avoids managing worker nodes. | Choose ECS on EC2 if sustained utilization and fleet control justify operating capacity providers. |
| EKS Auto Mode | Suitable if the team needs Kubernetes APIs, operators or Kubernetes portability. More Kubernetes concepts and cluster-level behavior for this simple service. | Select it when those APIs or ecosystem integrations become a requirement. |
| Lambda container | Good fit for bounded event/request invocations with compatible startup and runtime limits; not the natural shape for this continuously running ALB-backed service. | Select it if the workload becomes event-driven or short-lived and the invocation model fits. |

## Release and operations evidence

On 2026-12-26, the selected ECS Fargate service in `eu-west-2` was observed as ACTIVE with desired 1, running 1 and pending 0. The PRIMARY deployment was `COMPLETED`; ECS reported that the service had reached steady state. Its registered ALB target was `healthy`.

- Task definition revision 1 referenced `public.ecr.aws/nginx/nginx@sha256:72c9b856fee09b02f9e5ee29ab2b55ae9a3c3b59cf094baef1d05f5914d8cb17`.
- The current revision 2 referenced `public.ecr.aws/nginx/nginx@sha256:991f8a1a4e934b6054dce54482f57b3b1e63f56b8471d5b808d927aaeed91d2e`.
- The current task definition reserved 256 CPU units and 512 MiB memory and used the `awslogs` log driver. The load balancer health check used `/health`; the observed configuration was a 15-second interval, 5-second timeout and threshold 2. Deregistration delay was 300 seconds.
- The execution role had the AWS managed `AmazonECSTaskExecutionRolePolicy`. The distinct application task role had no attached managed policies or inline policies at inspection time. This is evidence of its current permissions, not proof of what a future application would need.
- A safe release rollback path is to update the service to the prior known-good task definition revision and verify the same target health and customer response. No endpoint or credentials are included in this record.

## Capacity, scaling and cost

The observed capstone service was one 256 CPU / 512 MiB Fargate task. No production load profile or representative workload window was collected, so this is a lab configuration, not a rightsizing conclusion. No scaling setting was changed on that service.

The capstone's ECS scaling step is supported by the separate, hands-on AWS target-tracking practice recorded in [`evidence/ecs-target-tracking/README.md`](../ecs-target-tracking/README.md) (2026-12-22). It used minimum 1, maximum 3 and a 60% CPU target. The bounded load was eight concurrent requests for four minutes; ECS scaled from one to two running tasks, then the original desired count was explicitly restored and the temporary stack was removed. The run completed 2,402 HTTP responses with zero errors. This verifies Fargate service task scaling on the selected route, but does not claim that the capstone service itself scaled or that the test workload represents its capacity. The scaling record does not include a dollar ceiling, so no monetary cap is claimed for that earlier run.

On 2026-12-27 I also tried target tracking on the temporary reliability service, with min 1, max 3, a target of one ALB request per target per minute, and 1,302 successful responses from eight clients over 45 seconds. The reliability stack began deletion before a scaling activity occurred. I removed the policy and scalable target; this attempt did not scale and is not counted as proof.

Observed cost drivers were the Fargate task, public Application Load Balancer, networking resources and public IPv4. These can continue to incur charges while idle. The temporary CloudFormation stack was removed after evidence capture; cleanup verification is recorded below. Exact cost depends on region, duration and current pricing and is not inferred here.

## Failure diagnosis and review

The selected service was healthy during the final observation, so no fault was injected into it. For a related ECS health-check diagnosis, the supplied `service-never-stable` incident shows distinct failure layers: an incorrect target-group path, a task security group that does not allow traffic from the ALB, a missing healthCheckGracePeriodSeconds allowance for slow startup, and an unavailable container health-check command can each prevent a service from stabilizing. Check target-group health reason, ECS service events, task/container health and task security-group source before changing the application. The incident is documentation-based here, not a failure observed in this capstone service.

Before a future release, verify the pinned image digest and scan result, review the execution/application role boundary, run the health check against the exact image, and observe target health plus application logs during rollout. The public NGINX image release demonstrates digest pinning and rollback mechanics; it does not demonstrate a private ECR push identity, image scan gate, application-specific IAM permissions or secret handling.

## Cleanup and limits

The selected service and its ALB/VPC resources were created by a dedicated temporary CloudFormation stack. Deletion was initiated after evidence capture. ECS drained the target and stopped the task, then the CloudFormation stack disappeared. The stack had left an empty ECS cluster behind; it was explicitly deleted. Final checks found no matching ECS cluster, service, active task definition, stack, tagged VPC or ALB. Inactive task-definition revisions remain in ECS history; they do not run workloads.

**Assessment:** the service-choice, release, health/log configuration and evidence boundaries are documented, and cleanup is verified. The matched ECS Fargate scaling practice was run hands-on in AWS and produced a scale-out result. No production capacity profile or dollar ceiling for a capstone-specific scaling run was measured. This self-review does not independently verify a competency.
