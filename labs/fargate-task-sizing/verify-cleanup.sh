#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export AWS_REGION=${AWS_REGION:-eu-west-2}
STACK_NAME=${STACK_NAME:-atlas-lab-fargate}

if ERROR=$(aws cloudformation describe-stacks --stack-name "$STACK_NAME" 2>&1); then
  echo "ERROR: CloudFormation stack $STACK_NAME still exists" >&2
  exit 1
elif [[ "$ERROR" != *"does not exist"* ]]; then
  echo "$ERROR" >&2
  exit 1
fi
echo "ok: CloudFormation stack $STACK_NAME is absent"
