#!/usr/bin/env bash
# Delete the temporary ECS load balancer tuning stack. The separately created ECS cluster remains.
set -Eeuo pipefail
export AWS_REGION=${AWS_REGION:-eu-west-2}
STACK_NAME=${STACK_NAME:-atlas-lab-ecs-tuning-20261226}

if status=$(aws cloudformation describe-stacks --stack-name "$STACK_NAME" \
  --query 'Stacks[0].StackStatus' --output text --region "$AWS_REGION" 2>&1); then
  if [[ "$status" == DELETE_IN_PROGRESS ]]; then
    aws cloudformation wait stack-delete-complete --stack-name "$STACK_NAME" --region "$AWS_REGION"
    printf 'Deleted stack %s; the ECS cluster was not part of the stack.\n' "$STACK_NAME"
    exit 0
  fi
elif [[ "$status" == *"does not exist"* ]]; then
  echo "Stack $STACK_NAME is already absent."
  exit 0
else
  printf 'ERROR: could not inspect stack %s: %s\n' "$STACK_NAME" "$status" >&2
  exit 1
fi

aws cloudformation delete-stack --stack-name "$STACK_NAME" --region "$AWS_REGION"
aws cloudformation wait stack-delete-complete --stack-name "$STACK_NAME" --region "$AWS_REGION"
printf 'Deleted stack %s; the ECS cluster was not part of the stack.\n' "$STACK_NAME"
