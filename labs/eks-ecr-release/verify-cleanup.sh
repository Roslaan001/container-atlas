#!/usr/bin/env bash
# Read-only check that the EKS namespace and dedicated ECR repository are gone.
set -uo pipefail
export AWS_REGION=${AWS_REGION:-eu-west-2}
EXPECTED_CONTEXT=atlas-lab-eks
NAMESPACE=atlas-eks-ecr-release
REPOSITORY_NAME=atlas-lab-eks-ecr-release
left=0

if ! context=$(kubectl config current-context 2>&1); then
  echo "Could not read the current kubectl context: $context" >&2
  exit 1
fi
if [[ "$context" != "$EXPECTED_CONTEXT" ]]; then
  echo "Cannot verify the namespace: current kubectl context is '$context', expected '$EXPECTED_CONTEXT'. Run: aws eks update-kubeconfig --region '$AWS_REGION' --name atlas-lab-eks --alias atlas-lab-eks" >&2
  exit 1
fi

if output=$(kubectl get namespace "$NAMESPACE" -o name --ignore-not-found=true 2>&1); then
  if [[ -n "$output" ]]; then
    echo "LEFT: Kubernetes namespace $output" >&2
    left=1
  else
    echo "ok:   Kubernetes namespace $NAMESPACE is absent"
  fi
else
  echo "Could not verify Kubernetes namespace state: $output" >&2
  exit 1
fi

if output=$(aws ecr describe-repositories --repository-names "$REPOSITORY_NAME" 2>&1); then
  echo "LEFT: ECR repository $REPOSITORY_NAME" >&2
  left=1
elif [[ "$output" == *RepositoryNotFoundException* ]]; then
  echo "ok:   ECR repository $REPOSITORY_NAME is absent"
else
  echo "Could not verify ECR repository state: $output" >&2
  exit 1
fi

if [[ "$left" == 0 ]]; then
  echo "Everything from the ECR-to-EKS practice is gone."
else
  echo "Some practice resources remain. Run ./cleanup.sh again." >&2
fi
exit "$left"
