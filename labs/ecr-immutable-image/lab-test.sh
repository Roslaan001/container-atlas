#!/usr/bin/env bash
# Runs the ECR immutable-tag lab end to end, including cleanup.
set -euo pipefail
cd "$(dirname "$0")"
export AWS_REGION=${AWS_REGION:-eu-west-2}
CONTAINER_RUNTIME=${CONTAINER_RUNTIME:-docker}
source ./setup.sh
trap './cleanup.sh; ./verify-cleanup.sh' EXIT

aws ecr get-login-password --region "$AWS_REGION" |
  "$CONTAINER_RUNTIME" login --username AWS --password-stdin "$ECR_REGISTRY"
"$CONTAINER_RUNTIME" build -t "$ECR_REPOSITORY:1.0.0" -f app/Dockerfile app/v1
"$CONTAINER_RUNTIME" push "$ECR_REPOSITORY:1.0.0"
"$CONTAINER_RUNTIME" build -t "$ECR_REPOSITORY:1.0.0" -f app/Dockerfile app/v2
if push_output=$("$CONTAINER_RUNTIME" push "$ECR_REPOSITORY:1.0.0" 2>&1); then
  echo "ERROR: ECR accepted an overwrite of the immutable tag" >&2
  exit 1
fi
printf '%s\n' "$push_output"
if ! grep -Eiq 'ImageTagAlreadyExistsException|tag .*already exists|repository .*immutable|immutable.*tag' <<< "$push_output"; then
  echo "ERROR: the push failed, but not with a recognizable immutable-tag rejection" >&2
  exit 1
fi
"$CONTAINER_RUNTIME" build -t "$ECR_REPOSITORY:2.0.0" -f app/Dockerfile app/v2
"$CONTAINER_RUNTIME" push "$ECR_REPOSITORY:2.0.0"
DIGEST=$(aws ecr describe-images --repository-name atlas-lab-ecr-immutable \
  --image-ids imageTag=2.0.0 --query 'imageDetails[0].imageDigest' --output text)
"$CONTAINER_RUNTIME" pull "$ECR_REPOSITORY@$DIGEST"
echo "ECR rejected an overwrite and returned digest $DIGEST"
