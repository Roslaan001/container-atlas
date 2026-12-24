---
title: Verify ECS service target tracking with bounded load
description: Configure CPU target tracking on a disposable ECS service and correlate CloudWatch metrics, scaling activity, task counts and cleanup.
atlas:
  type: practice
  services: [ECS, Fargate]
  status: aws-verified
  verified_by: [Roslaan001]
  last_reviewed: 2026-12-22
  level: intermediate
  environment: aws
  aws_region: eu-west-2
  competencies:
    - ecs.autoscaling.target-tracking
    - observability.metrics.container
  references:
    - title: Amazon ECS service auto scaling
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/service-auto-scaling.html
    - title: Target tracking scaling policies for Amazon ECS
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/service-autoscaling-targettracking.html
    - title: Application Auto Scaling scaling policy CLI reference
      url: https://docs.aws.amazon.com/cli/latest/reference/application-autoscaling/put-scaling-policy.html
  tested_with:
    - AWS CLI v2.43.5 in eu-west-2; ECS Fargate Linux platform version 1.4.0
    - Node.js v24.21.0 for the bounded HTTP load generator
  known_limitations:
    - CloudWatch metric publication and service scaling are asynchronous. The verified run required three consecutive one-minute CPU datapoints above the target before scale-out appeared.
    - This practice attaches to an existing disposable ECS service and does not create or delete the service. The validation environment was provisioned and removed separately.
    - ECS service desired-count scaling does not itself prove EC2 capacity-provider scaling. Fargate capacity is managed by AWS; ECS on EC2 requires separate capacity-provider evidence.
  assessment:
    mode: practical
    objective: Trace an ECS target-tracking decision from a service metric through Application Auto Scaling to task replacement and scale-in.
    task: |
      On a dedicated non-production ECS service with no user traffic, record its original scalable-target bounds and desired count. Register conservative minimum and maximum bounds, configure ECS average CPU target tracking, and apply a bounded request load for at most five minutes. Correlate the service metric, scaling activities, desired/running tasks and deployment events. Remove only the policy and scalable target created for this exercise and restore the original service desired count.
    acceptance_criteria:
      - Record account, region, cluster, service, launch type, original desired count, scalable-target bounds and any existing scaling policies before changing anything.
      - Configure a minimum and maximum appropriate for the sandbox and show the target-tracking policy JSON.
      - Correlate CloudWatch CPU metric data, Application Auto Scaling activities, ECS desired count and running task count with timestamps.
      - Explain why no scale-out occurred if the metric did not cross the target or the interval was too short; do not claim a successful scale based on policy creation alone.
      - Verify scale-in or restore the original desired count, delete only the policy created for this exercise, deregister only its scalable target, and confirm cleanup.
      - State the cost and availability implications of task replacement and the difference between service scaling and EC2 capacity scaling.
    evidence: command-output
    evaluation: self-assessed
---

This exercise attaches one target-tracking policy to an **existing disposable
ECS service**. It creates no cluster, service, load balancer or task definition.
Do not use production or a service receiving user traffic. Service scaling can
start billable tasks, and the scaling policy changes the service's desired
count. Keep the test within a cost limit you have approved, use a finite request
load, and stop if unexpected tasks or costs appear.

This practice covers ECS service-level task scaling. On EC2 launch type, record
capacity-provider and instance changes separately; an increase in task desired
count is not evidence that EC2 capacity successfully scaled.

The [AWS validation record](https://github.com/Roslaan001/container-atlas/blob/main/evidence/ecs-target-tracking/README.md)
captures a disposable Fargate run, including the scale-out event and cleanup.

## Preflight and record the existing state

Select the intended profile and region explicitly. Replace the placeholders and
confirm the account, cluster and service before making changes. The service
must be dedicated to the exercise, have no active users, and have an endpoint
you are authorized to load.

```bash
export AWS_PROFILE=sandbox
export AWS_REGION=eu-west-2
export CLUSTER=atlas-sandbox
export SERVICE=service-name
aws sts get-caller-identity
aws ecs describe-services --cluster "$CLUSTER" --services "$SERVICE" \
  --query 'services[0].[status,desiredCount,runningCount,pendingCount,launchType,capacityProviderStrategy]' \
  --output table
```

Record the original desired count and launch type. Check for existing scaling
targets and policies before continuing. Stop and choose another service if
either check returns anything. `register-scalable-target` also updates an
existing target, so a target without a policy is not safe to reuse here.

Save the exact original count before you proceed. The values below are examples
for a service whose initial desired count is one; if yours differs, calculate
the narrowest suitable range from that baseline and your approved cost limit.

```bash
export ORIGINAL_DESIRED_COUNT=1
```

```bash
RESOURCE_ID="service/$CLUSTER/$SERVICE"
aws application-autoscaling describe-scalable-targets \
  --service-namespace ecs --resource-ids "$RESOURCE_ID"
aws application-autoscaling describe-scaling-policies \
  --service-namespace ecs --resource-id "$RESOURCE_ID"

TARGET_COUNT=$(aws application-autoscaling describe-scalable-targets \
  --service-namespace ecs --resource-ids "$RESOURCE_ID" \
  --query 'length(ScalableTargets)' --output text)
POLICY_COUNT=$(aws application-autoscaling describe-scaling-policies \
  --service-namespace ecs --resource-id "$RESOURCE_ID" \
  --query 'length(ScalingPolicies)' --output text)
if [ "$TARGET_COUNT" != "0" ] || [ "$POLICY_COUNT" != "0" ]; then
  echo "Stop: this service already has an Application Auto Scaling target or policy." >&2
  exit 1
fi
```

Choose a narrow capacity range that allows at most two more tasks than the
baseline and that fits the sandbox's cost limit. For the example baseline of
one, the values below cap the service at three tasks. Keep the original minimum
and maximum values for cleanup notes. If the service does not publish the metric
you intend to use, stop rather than changing its architecture during this
exercise.

## Configure a CPU target

Register the scalable target with deliberate bounds. `MIN_CAPACITY` and
`MAX_CAPACITY` must be chosen from the preflight and cost limit, not copied
blindly:

```bash
export MIN_CAPACITY=1
export MAX_CAPACITY=3
aws application-autoscaling register-scalable-target \
  --service-namespace ecs \
  --scalable-dimension ecs:service:DesiredCount \
  --resource-id "$RESOURCE_ID" \
  --min-capacity "$MIN_CAPACITY" \
  --max-capacity "$MAX_CAPACITY"
```

Create a target-tracking policy with a conservative CPU target:

```bash
cat > /tmp/atlas-ecs-cpu-policy.json <<'JSON'
{
  "TargetValue": 60.0,
  "PredefinedMetricSpecification": {
    "PredefinedMetricType": "ECSServiceAverageCPUUtilization"
  },
  "ScaleOutCooldown": 120,
  "ScaleInCooldown": 300,
  "DisableScaleIn": false
}
JSON
aws application-autoscaling put-scaling-policy \
  --service-namespace ecs \
  --scalable-dimension ecs:service:DesiredCount \
  --resource-id "$RESOURCE_ID" \
  --policy-name atlas-practice-cpu-target \
  --policy-type TargetTrackingScaling \
  --target-tracking-scaling-policy-configuration file:///tmp/atlas-ecs-cpu-policy.json
```

## Observe a bounded load change

First capture the baseline and CloudWatch metric. Then use an existing load
generator only if it can enforce your chosen request-rate, duration and
concurrency bounds. Limit the load window to five minutes. Do not use a command
that runs indefinitely, and do not direct traffic at an endpoint with users.

```bash
aws ecs describe-services --cluster "$CLUSTER" --services "$SERVICE" \
  --query 'services[0].[desiredCount,runningCount,pendingCount]' --output table
aws application-autoscaling describe-scaling-activities \
  --service-namespace ecs --resource-id "$RESOURCE_ID" --max-results 10
```

Use CloudWatch metrics for `ECSServiceAverageCPUUtilization` and record their
timestamps alongside scaling activities and ECS desired/running counts. Wait
for the service to stabilize. Stop load at the agreed time even if scaling has
not occurred. A policy existing in AWS is not proof that a scaling decision
occurred.

## Remove only this exercise's configuration

Stop all load first. Restore the exact original service desired count if it
changed, then delete only the named policy and scalable target created above:

```bash
aws ecs update-service --cluster "$CLUSTER" --service "$SERVICE" \
  --desired-count "$ORIGINAL_DESIRED_COUNT"
aws application-autoscaling delete-scaling-policy \
  --service-namespace ecs \
  --scalable-dimension ecs:service:DesiredCount \
  --resource-id "$RESOURCE_ID" \
  --policy-name atlas-practice-cpu-target
aws application-autoscaling deregister-scalable-target \
  --service-namespace ecs \
  --scalable-dimension ecs:service:DesiredCount \
  --resource-id "$RESOURCE_ID"
aws application-autoscaling describe-scalable-targets \
  --service-namespace ecs --resource-ids "$RESOURCE_ID"
aws application-autoscaling describe-scaling-policies \
  --service-namespace ecs --resource-id "$RESOURCE_ID"
```

Confirm the exercise policy and target are absent and the original desired
count is restored. Do not deregister a pre-existing target or remove any
resources belonging to the service.
