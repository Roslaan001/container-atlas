#!/usr/bin/env bash
set -euo pipefail
export AWS_REGION=${AWS_REGION:-eu-west-2}
if output=$(aws ecr describe-repositories --repository-names atlas-lab-ecr-immutable 2>&1); then
  aws ecr delete-repository --repository-name atlas-lab-ecr-immutable --force >/dev/null
  echo "Repository and its images deleted."
else
  if [[ "$output" == *RepositoryNotFoundException* ]]; then
    echo "Repository is already absent."
  else
    echo "Could not confirm repository state: $output" >&2
    exit 1
  fi
fi
echo "Run ./verify-cleanup.sh to confirm."
