#!/usr/bin/env bash
# Maintainer script: runs the whole lab non-interactively, including cleanup, so it can be
# re-verified in AWS. Mirrors the commands on the lab page. Needs Podman. About 15 minutes.
set -euo pipefail
cd "$(dirname "$0")"
export AWS_REGION=${AWS_REGION:-eu-west-2}
FN=atlas-orders-fn
trap './cleanup.sh; ./verify-cleanup.sh' EXIT
t0=$(date +%s); el() { echo "[$(( $(date +%s) - t0 ))s] $*"; }

el "step 1: stack"
aws cloudformation deploy --stack-name atlas-lab-lambda --template-file stack.yaml --capabilities CAPABILITY_IAM \
  --tags project=container-atlas lab=lambda-container-first-function >/dev/null
out() { aws cloudformation describe-stacks --stack-name atlas-lab-lambda --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text; }
REPO=$(out RepositoryUri); ROLE=$(out FunctionRoleArn)

el "step 2: build and push v1"
podman build -q --platform linux/amd64 -t localhost/orders-fn:v1 app/v1 >/dev/null
aws ecr get-login-password | podman login --username AWS --password-stdin "${REPO%%/*}" >/dev/null
podman push -q --digestfile /tmp/atlas-v1.digest localhost/orders-fn:v1 "$REPO:v1"
V1="$REPO@$(cat /tmp/atlas-v1.digest)"
el "pushed $V1"
el "pushing the identical image to the same tag again:"
podman push -q localhost/orders-fn:v1 "$REPO:v1" 2>&1 | tail -1 && el "  accepted (same image, nothing changed)" || true
el "pushing a different image to the same tag:"
podman build -q --platform linux/amd64 -t localhost/orders-fn:v2 app/v2 >/dev/null
podman push -q localhost/orders-fn:v2 "$REPO:v1" 2>&1 | tail -2 || true

el "step 3: create the function from the digest"
aws lambda create-function --function-name "$FN" --package-type Image --code "ImageUri=$V1" \
  --role "$ROLE" --architectures x86_64 --memory-size 512 --timeout 30 \
  --tags project=container-atlas,lab=lambda-container-first-function >/dev/null
aws lambda wait function-active-v2 --function-name "$FN"
el "created; state $(aws lambda get-function --function-name "$FN" --query 'Configuration.State' --output text)"

el "step 4: cold and warm starts, v1"
./measure.sh "$FN" cold 3
./measure.sh "$FN" warm 3

el "step 5: build, push and deploy v2 (pandas)"
podman push -q --digestfile /tmp/atlas-v2.digest localhost/orders-fn:v2 "$REPO:v2"
aws lambda update-function-code --function-name "$FN" --image-uri "$REPO@$(cat /tmp/atlas-v2.digest)" >/dev/null
aws lambda wait function-updated-v2 --function-name "$FN"
./measure.sh "$FN" cold 3
./measure.sh "$FN" warm 3

el "step 6: what ECR stored"
aws ecr describe-images --repository-name atlas-lab/orders-fn \
  --query 'imageDetails[].[imageTags[0],imageSizeInBytes,imageManifestMediaType]' --output text
aws ecr describe-image-scan-findings --repository-name atlas-lab/orders-fn --image-id imageTag=v2 \
  --query '{status: imageScanStatus.status, counts: imageScanFindings.findingSeverityCounts}' --output json 2>&1 | head -12
aws ecr describe-image-scan-findings --repository-name atlas-lab/orders-fn --image-id imageTag=v2 \
  --query 'imageScanFindings.findings[?severity==`HIGH`].[name,severity,attributes[?key==`package_name`].value|[0],attributes[?key==`package_version`].value|[0]]' --output text 2>&1 | head -8
aws ecr describe-image-scan-findings --repository-name atlas-lab/orders-fn --image-id imageTag=v1 \
  --query '{status: imageScanStatus.status, counts: imageScanFindings.findingSeverityCounts}' --output json 2>&1 | head -12
el "step 7: cleanup (runs from the EXIT trap)"
