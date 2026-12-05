#!/usr/bin/env bash
# Delete the CloudFormation stack that owns the ordinary ECS Fargate service and its network.
set -euo pipefail
cd "$(dirname "$0")"
export AWS_REGION=${AWS_REGION:-eu-west-2}
STACK_NAME=${STACK_NAME:-atlas-lab-ecs-standard}

status=$(aws cloudformation list-stacks \
  --query "StackSummaries[?StackName=='${STACK_NAME}' && StackStatus!='DELETE_COMPLETE'].StackStatus | [0]" \
  --output text)
if [[ -z "$status" || "$status" == "None" ]]; then
  echo "No active CloudFormation stack named $STACK_NAME."
  exit 0
fi

echo "Deleting $STACK_NAME (ECS will drain its service before the load balancer and VPC are removed)."
aws cloudformation delete-stack --stack-name "$STACK_NAME"
if aws cloudformation wait stack-delete-complete --stack-name "$STACK_NAME"; then
  echo "Stack deleted. Run ./verify-cleanup.sh to check the account."
else
  echo "Stack deletion failed. Inspect the first DELETE_FAILED event in CloudFormation, fix the cause, then run this script again." >&2
  exit 1
fi
