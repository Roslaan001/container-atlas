#!/usr/bin/env bash
# Builds the Lambda lab's v1 image (labs/lambda-container-first-function/app/v1) with Finch and BuildKit twice, without
# and with a provenance attestation, pushes both to ECR, and tries to create a Lambda function from each. The Lambda
# lab tells Docker users to pass --provenance=false; this tests the same thing with BuildKit through Finch.
#
#   SUDO_OPTS=-A SUDO_ASKPASS=... ./lambda-provenance.sh   # or run it and type the sudo password; Finch needs root
#
# COST: well under US$0.01. Two small images in a repository and two functions, deleted at the end, including on
# failure. Needs: Finch with BuildKit, AWS CLI v2. Uses AWS_REGION (default eu-west-2).
set -uo pipefail
cd "$(dirname "$0")"
export AWS_REGION=${AWS_REGION:-eu-west-2}
S="sudo ${SUDO_OPTS:-}"; F="$S finch"
N=atlas-finch-lambda
APP=../../labs/lambda-container-first-function/app/v1
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
REGISTRY=$ACCOUNT.dkr.ecr.$AWS_REGION.amazonaws.com; REPO=$REGISTRY/$N
exec > >(sed -u "s/$ACCOUNT/111122223333/g") 2>&1
el() { echo; echo "[$(date -u +%T)] $*"; }
cleanup() {
  el "cleanup"
  for fn in $N-plain $N-provenance; do aws lambda delete-function --function-name $fn >/dev/null 2>&1 && echo "deleted function $fn"; aws logs delete-log-group --log-group-name /aws/lambda/$fn >/dev/null 2>&1; done
  aws ecr delete-repository --repository-name $N --force >/dev/null 2>&1 && echo "deleted repository $N"
  aws iam detach-role-policy --role-name $N --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole >/dev/null 2>&1
  aws iam delete-role --role-name $N >/dev/null 2>&1 && echo "deleted role $N"
  $F rmi -f "$REPO:plain" "$REPO:provenance" >/dev/null 2>&1
}
trap cleanup EXIT

el "$AWS_REGION, $($F version 2>/dev/null | grep -m1 -E '^ Version' | xargs), buildctl $(buildctl --version | awk '{print $3}')"
aws ecr create-repository --repository-name $N --tags Key=project,Value=container-atlas --query 'repository.repositoryName' --output text
ROLE=$(aws iam create-role --role-name $N --tags Key=project,Value=container-atlas --query Role.Arn --output text \
  --assume-role-policy-document '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"lambda.amazonaws.com"},"Action":"sts:AssumeRole"}]}')
aws iam attach-role-policy --role-name $N --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole
aws ecr get-login-password | $F login --username AWS --password-stdin "$REGISTRY" >/dev/null 2>&1 && echo "logged in to ECR"
sleep 10   # let the new role propagate

# try <tag> <extra build flags…>
try() {
  local tag=$1; shift
  el "build $tag: finch build --platform linux/amd64 $*"
  $F build -q --platform linux/amd64 "$@" -t "$REPO:$tag" $APP >/dev/null 2>&1 && echo "built" || { echo "BUILD FAILED"; return; }
  $F push -q "$REPO:$tag" >/dev/null 2>&1 && echo "pushed" || { echo "PUSH FAILED"; $F push "$REPO:$tag" 2>&1 | tail -2; return; }
  echo "manifest media type in ECR: $(aws ecr describe-images --repository-name $N --image-ids imageTag=$tag --query 'imageDetails[0].imageManifestMediaType' --output text)"
  local idx; idx=$(aws ecr batch-get-image --repository-name $N --image-ids imageTag=$tag --query 'images[0].imageManifest' --output text)
  echo "$idx" | python3 -I -c '
import json, sys
m = json.load(sys.stdin)
for d in m.get("manifests", []):
    p = d.get("platform", {}); a = d.get("annotations", {})
    print("  entry:", d["mediaType"], p.get("os"), p.get("architecture"), a.get("vnd.docker.reference.type", ""))
print("  index entries:", len(m.get("manifests", [])))'
  if out=$(aws lambda create-function --function-name "$N-$tag" --package-type Image --code "ImageUri=$REPO:$tag" \
      --role "$ROLE" --architectures x86_64 --memory-size 512 --timeout 30 --query 'State' --output text 2>&1); then
    echo "create-function: accepted ($out)"
    aws lambda wait function-active-v2 --function-name "$N-$tag" && aws lambda invoke --function-name "$N-$tag" --cli-binary-format raw-in-base64-out --payload '{}' /tmp/$N.out --query StatusCode --output text >/dev/null && echo "invoke: $(cut -c1-120 /tmp/$N.out)"
  else
    echo "create-function: REFUSED"; echo "$out" | tr '\n' ' ' | grep -o 'An error occurred.*' | cut -c1-400
  fi
}
[ "${ONLY:-}" = provenance ] || try plain
try provenance --provenance=mode=min
el "done; cleanup runs on exit"
