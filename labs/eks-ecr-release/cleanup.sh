#!/usr/bin/env bash
# Delete the practice namespace before its private ECR repository. Safe to run more than once.
set -euo pipefail
export AWS_REGION=${AWS_REGION:-eu-west-2}
EXPECTED_CONTEXT=atlas-lab-eks
NAMESPACE=atlas-eks-ecr-release
REPOSITORY_NAME=atlas-lab-eks-ecr-release

context=$(kubectl config current-context)
if [[ "$context" != "$EXPECTED_CONTEXT" ]]; then
  echo "Current kubectl context is '$context', expected '$EXPECTED_CONTEXT'. Run: aws eks update-kubeconfig --region '$AWS_REGION' --name atlas-lab-eks --alias atlas-lab-eks" >&2
  exit 1
fi

kubectl delete namespace "$NAMESPACE" --ignore-not-found=true --wait=true --timeout=5m

if output=$(aws ecr describe-repositories --repository-names "$REPOSITORY_NAME" 2>&1); then
  aws ecr delete-repository --repository-name "$REPOSITORY_NAME" --force >/dev/null
  echo "Practice namespace and ECR repository deleted."
elif [[ "$output" == *RepositoryNotFoundException* ]]; then
  echo "Practice namespace deleted; ECR repository is already absent."
else
  echo "Could not confirm ECR repository state: $output" >&2
  exit 1
fi

echo "Run ./verify-cleanup.sh to confirm."
