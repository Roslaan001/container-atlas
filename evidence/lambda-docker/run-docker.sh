#!/usr/bin/env bash
# The Lambda lab (labs/lambda-container-first-function) with Docker instead of Podman, for issue #12 and the lab
# page's Docker advice. Uses the lab's own stack, function name, app and cleanup scripts. It checks:
#   1. a plain `docker build --platform linux/amd64` (Buildx defaults): what ECR stores, and whether Lambda accepts it;
#   2. the page's Docker command, `docker build --platform linux/amd64 --provenance=false`: the same two things;
#   3. pushing a different image to an existing tag in the lab's immutable repository: Docker's error text;
#   4. deploying v2 (pandas) the same way.
# COST: well under US$0.01 (an ECR repository for a few minutes, a few Lambda invocations). Everything is deleted
# by the lab's cleanup.sh, then checked by its verify-cleanup.sh, including on failure.
# Needs Docker with Buildx, AWS CLI v2. Uses AWS_REGION (default eu-west-2).
set -uo pipefail
cd "$(dirname "$0")"
export AWS_REGION=${AWS_REGION:-eu-west-2}
LAB=../../labs/lambda-container-first-function
FN=atlas-orders-fn
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
exec > >(sed -u "s/$ACCOUNT/111122223333/g") 2>&1
t0=$(date +%s); el() { echo; echo "[$(date -u +%T)] [$(( $(date +%s) - t0 ))s] $*"; }
finish() {
  el "cleanup: the lab's cleanup.sh, then verify-cleanup.sh"
  ( cd $LAB && ./cleanup.sh && ./verify-cleanup.sh )
  docker rmi -f atlas-orders-fn:v1-default atlas-orders-fn:v1 atlas-orders-fn:v2 >/dev/null 2>&1
  [ -n "${REPO:-}" ] && docker logout "${REPO%%/*}" >/dev/null 2>&1
  echo "local images removed, registry login removed"
}
trap finish EXIT
digest() { aws ecr describe-images --repository-name atlas-lab/orders-fn --image-ids imageTag=$1 --query 'imageDetails[0].imageDigest' --output text; }
mediatype() { aws ecr describe-images --repository-name atlas-lab/orders-fn --image-ids imageTag=$1 --query 'imageDetails[0].imageManifestMediaType' --output text; }

el "versions"
docker version --format 'Docker client {{.Client.Version}}, server {{.Server.Version}}'
docker buildx version
docker info --format 'image store: {{range .DriverStatus}}{{index . 0}}={{index . 1}} {{end}}'
aws --version

el "step 1: the lab's stack (ECR repository with immutable tags, function role)"
aws cloudformation deploy --stack-name atlas-lab-lambda --template-file $LAB/stack.yaml --capabilities CAPABILITY_IAM \
  --tags project=container-atlas lab=lambda-container-first-function >/dev/null || exit 1
out() { aws cloudformation describe-stacks --stack-name atlas-lab-lambda --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text; }
REPO=$(out RepositoryUri); ROLE=$(out FunctionRoleArn)
aws ecr get-login-password | docker login --username AWS --password-stdin "${REPO%%/*}" 2>&1 | grep -v -i warning

el "step 2a: plain build, Buildx defaults: docker build --platform linux/amd64"
docker build -q --platform linux/amd64 -t atlas-orders-fn:v1-default $LAB/app/v1
docker tag atlas-orders-fn:v1-default "$REPO:v1-default"
docker push -q "$REPO:v1-default"
echo "ECR media type: $(mediatype v1-default)"
echo "-- docker buildx imagetools inspect"
docker buildx imagetools inspect "$REPO:v1-default" | sed -n 1,20p
echo "-- create-function from it"
aws lambda create-function --function-name "$FN" --package-type Image --code "ImageUri=$REPO@$(digest v1-default)" \
  --role "$ROLE" --architectures x86_64 --memory-size 512 --timeout 30 --query 'State' --output text 2>&1
aws lambda delete-function --function-name "$FN" >/dev/null 2>&1 && echo "(a function was created, so it was deleted again before the next step)"

el "step 2b: the page's command: docker build --platform linux/amd64 --provenance=false"
docker build -q --platform linux/amd64 --provenance=false -t atlas-orders-fn:v1 $LAB/app/v1
docker tag atlas-orders-fn:v1 "$REPO:v1"
docker push -q "$REPO:v1"
echo "ECR media type: $(mediatype v1)"
echo "-- create-function from it"
V1="$REPO@$(digest v1)"
aws lambda create-function --function-name "$FN" --package-type Image --code "ImageUri=$V1" \
  --role "$ROLE" --architectures x86_64 --memory-size 512 --timeout 30 \
  --tags project=container-atlas,lab=lambda-container-first-function --query 'State' --output text 2>&1
aws lambda wait function-active-v2 --function-name "$FN" && echo "state: $(aws lambda get-function --function-name "$FN" --query 'Configuration.State' --output text)"
echo "-- invoke"
aws lambda invoke --function-name "$FN" --payload '{}' --cli-binary-format raw-in-base64-out --log-type Tail /tmp/atlas-docker-out.json \
  --query 'LogResult' --output text | base64 -d | grep -E '^REPORT' | sed 's/RequestId: [^ ]*/RequestId: …/'
echo "response: $(cat /tmp/atlas-docker-out.json)"

el "step 3: push a different image to the existing tag v1 (immutable repository)"
docker build -q --platform linux/amd64 --provenance=false -t atlas-orders-fn:v2 $LAB/app/v2
docker tag atlas-orders-fn:v2 "$REPO:v1"
docker push "$REPO:v1" 2>&1 | tail -2
echo "-- the same image again to the same tag"
docker tag atlas-orders-fn:v1 "$REPO:v1"
docker push "$REPO:v1" 2>&1 | tail -1

el "step 4: v2 (pandas) with the page's command, deployed by digest"
docker tag atlas-orders-fn:v2 "$REPO:v2"
docker push -q "$REPO:v2"
echo "ECR media type: $(mediatype v2)"
aws lambda update-function-code --function-name "$FN" --image-uri "$REPO@$(digest v2)" --query 'LastUpdateStatus' --output text
aws lambda wait function-updated-v2 --function-name "$FN" && echo "updated: $(aws lambda get-function --function-name "$FN" --query 'Configuration.LastUpdateStatus' --output text)"
aws lambda invoke --function-name "$FN" --payload '{}' --cli-binary-format raw-in-base64-out /tmp/atlas-docker-out.json >/dev/null
echo "response: $(cat /tmp/atlas-docker-out.json)"

el "what ECR stored"
aws ecr describe-images --repository-name atlas-lab/orders-fn --query 'sort_by(imageDetails,&imagePushedAt)[].[imageTags[0],imageSizeInBytes,imageManifestMediaType]' --output text
el "done; cleanup runs on exit"
