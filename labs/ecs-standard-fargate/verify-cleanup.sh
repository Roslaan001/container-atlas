#!/usr/bin/env bash
# Read-only checks that the standard ECS lab resources are gone.
set -uo pipefail
export AWS_REGION=${AWS_REGION:-eu-west-2}
STACK_NAME=${STACK_NAME:-atlas-lab-ecs-standard}
CLUSTER_NAME=${CLUSTER_NAME:-atlas-lab-ecs-standard}
SERVICE_NAME=${SERVICE_NAME:-atlas-lab-ecs-standard-web}
left=0
check() {
  local label="$1" value="$2"
  if [[ -n "$value" && "$value" != "None" ]]; then
    echo "LEFT: $label: $value"
    left=1
  else
    echo "ok:   $label"
  fi
}

if STACK=$(aws cloudformation describe-stacks --stack-name "$STACK_NAME" \
  --query 'Stacks[0].StackStatus' --output text 2>&1); then
  check "CloudFormation stack" "$STACK"
elif [[ "$STACK" == *"does not exist"* ]]; then
  check "CloudFormation stack" ""
else
  echo "ERROR: could not verify CloudFormation stack: $STACK" >&2
  left=1
fi
check_aws() {
  local label="$1"
  shift
  local value
  if value=$("$@" 2>&1); then
    check "$label" "$value"
  else
    echo "ERROR: could not verify $label: $value" >&2
    left=1
  fi
}
check_aws "active ECS cluster" aws ecs describe-clusters --clusters "$CLUSTER_NAME" \
  --query "clusters[?status=='ACTIVE'].clusterName" --output text
check_aws "active ECS service" aws ecs describe-services --cluster "$CLUSTER_NAME" --services "$SERVICE_NAME" \
  --query "services[?status=='ACTIVE'].serviceName" --output text
check_aws "load balancer" aws elbv2 describe-load-balancers \
  --query "LoadBalancers[?LoadBalancerName=='atlas-lab-ecs-standard-alb'].LoadBalancerName" --output text
check_aws "lab security groups" aws ec2 describe-security-groups \
  --filters Name=tag:lab,Values=ecs-standard-fargate --query 'SecurityGroups[].GroupId' --output text
check_aws "lab log group" aws logs describe-log-groups --log-group-name-prefix /container-atlas/ecs-standard-fargate \
  --query 'logGroups[].logGroupName' --output text
check_aws "active task definition family" aws ecs list-task-definitions \
  --family-prefix atlas-lab-ecs-standard-web --status ACTIVE --query 'taskDefinitionArns[]' --output text
if [[ "$left" == 0 ]]; then
  echo "Everything from the standard ECS lab is gone."
else
  echo "Some lab resources remain. Run ./cleanup.sh again, then inspect the AWS resource named above." >&2
fi
exit "$left"
