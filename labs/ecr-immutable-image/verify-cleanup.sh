#!/usr/bin/env bash
set -uo pipefail
export AWS_REGION=${AWS_REGION:-eu-west-2}
if output=$(aws ecr describe-repositories --repository-names atlas-lab-ecr-immutable 2>&1); then
  echo "LEFT: ECR repository atlas-lab-ecr-immutable" >&2
  exit 1
elif [[ "$output" == *RepositoryNotFoundException* ]]; then
  echo "ok: ECR repository atlas-lab-ecr-immutable is absent"
else
  echo "Could not verify the repository state: $output" >&2
  exit 1
fi
