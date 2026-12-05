#!/usr/bin/env bash
# Remove only the standalone standard ECS lab resources. Safe to rerun.
set -euo pipefail
cd "$(dirname "$0")"
export AWS_REGION=${AWS_REGION:-eu-west-2}
STACK_NAME=${STACK_NAME:-atlas-lab-ecs-standard}
CLUSTER_NAME=${CLUSTER_NAME:-atlas-lab-ecs-standard}
SERVICE_NAME=${SERVICE_NAME:-atlas-lab-ecs-standard-web}

if SERVICE_STATUS=$(aws ecs describe-services --cluster "$CLUSTER_NAME" --services "$SERVICE_NAME" \
  --query 'services[0].status' --output text 2>&1); then
  if [[ "$SERVICE_STATUS" == "ACTIVE" ]]; then
    echo "== deleting ECS service $SERVICE_NAME"
    aws ecs delete-service --cluster "$CLUSTER_NAME" --service "$SERVICE_NAME" --force >/dev/null
  fi
elif [[ "$SERVICE_STATUS" == *"ClusterNotFoundException"* || "$SERVICE_STATUS" == *"ServiceNotFoundException"* ]]; then
  echo "== ECS service $SERVICE_NAME is already absent"
else
  echo "ERROR: could not inspect ECS service: $SERVICE_STATUS" >&2
  exit 1
fi

if STACK_STATUS=$(aws cloudformation describe-stacks --stack-name "$STACK_NAME" \
  --query 'Stacks[0].StackStatus' --output text 2>&1); then
  echo "== deleting CloudFormation stack $STACK_NAME"
  aws cloudformation delete-stack --stack-name "$STACK_NAME"
  aws cloudformation wait stack-delete-complete --stack-name "$STACK_NAME"
elif [[ "$STACK_STATUS" == *"does not exist"* ]]; then
  echo "== CloudFormation stack $STACK_NAME is already absent"
else
  echo "ERROR: could not inspect CloudFormation stack: $STACK_STATUS" >&2
  exit 1
fi

echo "Now run ./verify-cleanup.sh"
