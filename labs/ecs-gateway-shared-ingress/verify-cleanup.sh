#!/usr/bin/env bash
# Read-only check that nothing from the ECS Gateway lab remains. Exits 1 if anything remains.
set -uo pipefail

export AWS_REGION="${AWS_REGION:-eu-west-2}"
STACK_NAME="atlas-lab-gateway"
GATEWAY_NAME="atlas-lab-gw"
CLUSTER_NAME="atlas-lab-gateway"
left=0

check() {
  if [ -n "$2" ] && [ "$2" != "None" ]; then
    echo "LEFT: $1: $2"
    left=1
  else
    echo "ok:   $1"
  fi
}

check "CloudFormation stack" "$(aws cloudformation describe-stacks --stack-name "${STACK_NAME}" --query 'Stacks[0].StackStatus' --output text 2>/dev/null)"
check "ECS Gateway" "$(aws ecs describe-gateway --gateway "${GATEWAY_NAME}" --query 'gateway.status' --output text 2>/dev/null)"
check "ECS cluster" "$(aws ecs describe-clusters --clusters "${CLUSTER_NAME}" --query "clusters[?status=='ACTIVE'].clusterName" --output text 2>/dev/null)"
check "lab VPC" "$(aws ec2 describe-vpcs --filters Name=tag:lab,Values=ecs-gateway-shared-ingress --query 'Vpcs[].VpcId' --output text 2>/dev/null)"
check "log groups" "$(aws logs describe-log-groups --log-group-name-prefix /aws/ecs/atlas-lab-gateway --query 'logGroups[].logGroupName' --output text 2>/dev/null)"
check "task definitions" "$(aws ecs list-task-definitions --status ACTIVE --query 'taskDefinitionArns[]' --output text 2>/dev/null | tr '\t' '\n' | grep '/atlas-lab-gateway-' || true)"

if [ "$left" = 0 ]; then
  echo "Everything from the lab is gone."
else
  echo "Some resources remain. Run ./cleanup.sh again." >&2
fi
exit "$left"
