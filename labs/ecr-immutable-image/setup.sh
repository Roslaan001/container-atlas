#!/usr/bin/env bash
set -euo pipefail
export AWS_REGION=${AWS_REGION:-eu-west-2}
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
ECR_REGISTRY="${ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com"
ECR_REPOSITORY="${ECR_REGISTRY}/atlas-lab-ecr-immutable"
export ECR_REGISTRY ECR_REPOSITORY

if output=$(aws ecr describe-repositories --repository-names atlas-lab-ecr-immutable 2>&1); then
  echo "Repository atlas-lab-ecr-immutable already exists. Run ./cleanup.sh first." >&2
  exit 1
elif [[ "$output" != *RepositoryNotFoundException* ]]; then
  echo "Could not check repository state: $output" >&2
  exit 1
fi

aws ecr create-repository \
  --repository-name atlas-lab-ecr-immutable \
  --image-tag-mutability IMMUTABLE \
  --tags Key=project,Value=container-atlas Key=lab,Value=ecr-immutable-image >/dev/null

echo "Created private repository $ECR_REPOSITORY with immutable tags."
