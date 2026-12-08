#!/usr/bin/env bash
# Draft instructional helper. Deletes the CloudFormation service/network stack, then ECR images.
set -euo pipefail
export AWS_REGION=${AWS_REGION:-eu-west-2}
LAB_SUFFIX=${LAB_SUFFIX:-first}
STACK="atlas-lab-ecs-ecr-${LAB_SUFFIX}"
REPOSITORY="atlas-lab-ecs-ecr-${LAB_SUFFIX}"
[[ "$LAB_SUFFIX" =~ ^[a-z0-9-]{1,12}$ ]] || { echo "LAB_SUFFIX must use 1–12 lowercase letters, digits, or hyphens." >&2; exit 2; }

if [[ "${CONFIRM_AWS_CHARGES:-}" != "I UNDERSTAND AWS CHARGES" ]]; then
  echo "Read the cleanup section, then run with CONFIRM_AWS_CHARGES='I UNDERSTAND AWS CHARGES'." >&2
  exit 2
fi
aws sts get-caller-identity --output table
read -r -p "Type DELETE to remove stack $STACK and ECR repository $REPOSITORY: " answer
[[ "$answer" == DELETE ]] || { echo "Stopped."; exit 2; }

if aws cloudformation describe-stacks --stack-name "$STACK" >/dev/null 2>&1; then
  aws cloudformation delete-stack --stack-name "$STACK"
  aws cloudformation wait stack-delete-complete --stack-name "$STACK"
fi
if aws ecr describe-repositories --repository-names "$REPOSITORY" >/dev/null 2>&1; then
  aws ecr delete-repository --repository-name "$REPOSITORY" --force >/dev/null
fi
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
docker logout "${ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com" >/dev/null 2>&1 || true
docker image rm \
  "${ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com/${REPOSITORY}:1.0.0" \
  "${ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com/${REPOSITORY}:2.0.0" \
  >/dev/null 2>&1 || true
echo "Cleanup commands completed. Run ./verify-cleanup.sh to check the stack and repository."
