#!/usr/bin/env bash
# Create a dedicated private, immutable ECR repository for the ECR-to-EKS practice.
set -euo pipefail
export AWS_REGION=${AWS_REGION:-eu-west-2}
REPOSITORY_NAME=atlas-lab-eks-ecr-release

if [[ "${1:-}" == "--environment" ]]; then
  ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
  export ECR_REGISTRY="${ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com"
  export ECR_REPOSITORY="${ECR_REGISTRY}/${REPOSITORY_NAME}"
  printf 'ECR_REGISTRY=%s\nECR_REPOSITORY=%s\n' "$ECR_REGISTRY" "$ECR_REPOSITORY"
  return 0 2>/dev/null || exit 0
fi

if output=$(aws ecr describe-repositories --repository-names "$REPOSITORY_NAME" 2>&1); then
  echo "Repository $REPOSITORY_NAME already exists. Inspect it and remove it with ./cleanup.sh before starting again." >&2
  exit 1
elif [[ "$output" != *RepositoryNotFoundException* ]]; then
  echo "Could not check repository state: $output" >&2
  exit 1
fi

aws ecr create-repository \
  --repository-name "$REPOSITORY_NAME" \
  --image-tag-mutability IMMUTABLE \
  --tags Key=project,Value=container-atlas Key=lab,Value=eks-ecr-release >/dev/null

ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
echo "Created private immutable repository ${ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com/${REPOSITORY_NAME}."
