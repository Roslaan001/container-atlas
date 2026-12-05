#!/usr/bin/env bash
# Read-only check that the lab's billable and account-scoped resources are gone.
set -uo pipefail
export AWS_REGION=${AWS_REGION:-eu-west-2}
STACK_NAME=${STACK_NAME:-atlas-lab-ecs-standard}
left=0

check() {
  local label=$1 result
  shift
  if ! result=$("$@" --output text 2>&1); then
    echo "CHECK FAILED: $label: $result" >&2
    left=1
  elif [[ -n "$result" && "$result" != "None" && "$result" != "None None" ]]; then
    echo "LEFT: $label: $result"
    left=1
  else
    echo "ok:   $label"
  fi
}

check "active CloudFormation stack" aws cloudformation list-stacks \
  --query "StackSummaries[?StackName=='${STACK_NAME}' && StackStatus!='DELETE_COMPLETE'].StackName | [0]"
check "active ECS cluster" aws ecs describe-clusters --clusters "$STACK_NAME" \
  --query "clusters[?status=='ACTIVE'].clusterName | [0]"
check "Application Load Balancer" aws elbv2 describe-load-balancers \
  --query "LoadBalancers[?LoadBalancerName=='${STACK_NAME}'].LoadBalancerName | [0]"
check "target group" aws elbv2 describe-target-groups \
  --query "TargetGroups[?TargetGroupName=='atlas-ecs-standard'].TargetGroupName | [0]"
check "lab VPC" aws ec2 describe-vpcs \
  --filters Name=tag:lab,Values=ecs-standard-fargate-service --query 'Vpcs[0].VpcId'
check "lab log group" aws logs describe-log-groups \
  --log-group-name-prefix /container-atlas/ecs-standard-fargate-service --query 'logGroups[0].logGroupName'
check "active task definition" aws ecs list-task-definitions --family-prefix atlas-lab-ecs-standard \
  --status ACTIVE --query 'taskDefinitionArns[0]'

if [[ "$left" == 0 ]]; then
  echo "Everything billable from the lab is gone. ECS may retain an inactive task-definition revision; it cannot run and has no hourly charge."
else
  echo "Some resources remain or a read-only check failed. Run ./cleanup.sh again, then inspect CloudFormation Events and the lab's manual cleanup steps." >&2
fi
exit "$left"
