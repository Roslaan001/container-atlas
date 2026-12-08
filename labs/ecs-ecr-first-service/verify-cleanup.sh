#!/usr/bin/env bash
# Read-only checks. A successful delete command alone is not evidence of cleanup.
set -uo pipefail
export AWS_REGION=${AWS_REGION:-eu-west-2}
LAB_SUFFIX=${LAB_SUFFIX:-first}
STACK="atlas-lab-ecs-ecr-${LAB_SUFFIX}"
REPOSITORY="atlas-lab-ecs-ecr-${LAB_SUFFIX}"
[[ "$LAB_SUFFIX" =~ ^[a-z0-9-]{1,12}$ ]] || { echo "LAB_SUFFIX must use 1–12 lowercase letters, digits, or hyphens." >&2; exit 2; }
left=0
if output=$(aws cloudformation describe-stacks --stack-name "$STACK" 2>&1); then
  echo "LEFT: stack $STACK still exists"; left=1
elif [[ "$output" == *ValidationError* && "$output" == *"does not exist"* ]]; then
  echo "ok: stack $STACK is absent"
else
  echo "Could not verify stack state: $output" >&2; left=1
fi
if output=$(aws ecr describe-repositories --repository-names "$REPOSITORY" 2>&1); then
  echo "LEFT: ECR repository $REPOSITORY still exists"; left=1
elif [[ "$output" == *RepositoryNotFoundException* ]]; then
  echo "ok: ECR repository $REPOSITORY is absent"
else
  echo "Could not verify ECR state: $output" >&2; left=1
fi
exit "$left"
