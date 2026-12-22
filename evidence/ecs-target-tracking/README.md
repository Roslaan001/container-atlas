# ECS target-tracking validation

This record supports [`ecs-service-autoscaling.md`](../../content/docs/practices/ecs-service-autoscaling.md).

## Environment and setup

- Date: 2026-12-22 (Africa/Lagos, UTC+01:00)
- AWS account: `111122223333` (masked)
- Region: `eu-west-2`
- ECS launch type: Fargate, Linux platform version `1.4.0`
- AWS CLI: `2.43.5`
- Load generator runtime: Node.js `v24.21.0`
- Service: `atlas-ecs-target-tracking-validation` in cluster `atlas-ecs-target-tracking-validation`
- Baseline: desired 1, running 1, pending 0; no pre-existing scalable target or scaling policy
- Bounds: minimum 1, maximum 3; target CPU 60%; scale-out cooldown 120 seconds; scale-in cooldown 300 seconds

The test used a temporary CloudFormation stack with a dedicated VPC, one Fargate
service, and an internet-facing ALB whose port 80 ingress was limited to the
test workstation's public IPv4 `/32`. The task security group accepted port
8080 only from that ALB. No production service or existing lab resources were
changed. Request load was capped at eight concurrent requests for four minutes.

The configuration file passed to `--target-tracking-scaling-policy-configuration`
contained the configuration object itself (the `TargetValue`, metric and
cooldown fields), without an outer `TargetTrackingScalingPolicyConfiguration`
key. That is the shape required by the AWS CLI option.

## Observed result

| Time (WAT) | Observation |
|---|---|
| 08:01 | Temporary ECS service reached desired 1, running 1, pending 0; ALB target healthy. |
| 08:22 | ECS service average CPU: 66.66%. |
| 08:23 | ECS service average CPU: 99.97%. |
| 08:24 | ECS service average CPU: 99.57%. |
| 08:27:24 | Target-tracking high alarm entered `ALARM`; Application Auto Scaling activity `Successful`, “Setting desired count to 2.” |
| 08:27–08:29 | ECS reached desired 2, running 2, pending 0. |
| 08:29 | Original desired count restored to 1; service stabilized at desired 1, running 1, pending 0. |

The successful bounded load run completed 2,402 HTTP responses with zero
errors. The first attempts did not produce valid load evidence because of
workstation DNS and request-timeout issues; those results were excluded. The
successful run sustained three consecutive one-minute datapoints above the
60% target. Scaling was asynchronous, so the scale-out activity appeared after
the third datapoint rather than immediately when the threshold was first
crossed.

Automatic scale-in was not used as the cleanup check. The original desired
count was explicitly restored after stopping load, as allowed by the exercise.

## Cleanup verification

- Deleted only the `atlas-practice-cpu-target` scaling policy.
- Deregistered only the scalable target created for this run.
- Confirmed Application Auto Scaling returned no target or policy for the service.
- Confirmed the target-tracking CloudWatch alarms were removed with the policy.
- Confirmed ECS stabilized at the original desired count of 1.
- Deleted the temporary CloudFormation stack, including the Fargate service,
  ALB, task definition, IAM role, log group, security groups, subnets and VPC.

This run demonstrates service task scaling on Fargate. It does not test ECS
EC2 capacity-provider scaling or establish production capacity for the
synthetic CPU workload.
