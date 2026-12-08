#!/usr/bin/env bash
# Draft instructional helper. It creates a private ECR repository and pushes two images.
set -euo pipefail
cd "$(dirname "$0")"
export AWS_REGION=${AWS_REGION:-eu-west-2}
LAB_SUFFIX=${LAB_SUFFIX:-first}
REPOSITORY="atlas-lab-ecs-ecr-${LAB_SUFFIX}"
[[ "$LAB_SUFFIX" =~ ^[a-z0-9-]{1,12}$ ]] || { echo "LAB_SUFFIX must use 1–12 lowercase letters, digits, or hyphens." >&2; exit 2; }

if [[ "${CONFIRM_AWS_CHARGES:-}" != "I UNDERSTAND AWS CHARGES" ]]; then
  echo "Read the lab cost and cleanup sections, then run with CONFIRM_AWS_CHARGES='I UNDERSTAND AWS CHARGES'." >&2
  exit 2
fi
aws sts get-caller-identity --output table
read -r -p "Confirm this is your sandbox account and Region ${AWS_REGION} by typing CREATE: " answer
[[ "$answer" == CREATE ]] || { echo "Stopped."; exit 2; }

if aws ecr describe-repositories --repository-names "$REPOSITORY" >/dev/null 2>&1; then
  echo "Repository $REPOSITORY already exists. Run cleanup.sh first or choose another LAB_SUFFIX." >&2
  exit 1
fi
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
REGISTRY="${ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com"
aws ecr create-repository --repository-name "$REPOSITORY" \
  --image-tag-mutability IMMUTABLE --image-scanning-configuration scanOnPush=true \
  --tags Key=project,Value=container-atlas Key=lab,Value=ecs-ecr-first-service >/dev/null
aws ecr get-login-password --region "$AWS_REGION" | docker login --username AWS --password-stdin "$REGISTRY"
for version in 1.0.0 2.0.0; do
  docker build --platform linux/amd64 --build-arg APP_VERSION="$version" \
    --tag "$REGISTRY/$REPOSITORY:$version" app
  docker push "$REGISTRY/$REPOSITORY:$version"
  digest=$(aws ecr describe-images --repository-name "$REPOSITORY" \
    --image-ids imageTag="$version" --query 'imageDetails[0].imageDigest' --output text)
  image_uri="${REGISTRY}/${REPOSITORY}@${digest}"
  if [[ "$version" == 1.0.0 ]]; then printf 'export V1=%q\n' "$image_uri"; fi
  if [[ "$version" == 2.0.0 ]]; then printf 'export V2=%q\n' "$image_uri"; fi
done
echo "Copy the two export lines into this shell. Use V1 for the first stack deployment."
