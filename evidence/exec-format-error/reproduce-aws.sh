#!/usr/bin/env bash
# Reproduces the AWS evidence for the "exec format error" incident on ECS Fargate and Lambda.
#
# COST: a few US cents. It pushes about 450 MB of images to a temporary ECR repository, runs
# three short 0.25 vCPU / 512 MiB Fargate tasks, creates three Lambda functions and invokes two
# of them once. The VPC has an internet gateway but no NAT gateway or load balancer.
# Everything is deleted when the script exits, including on failure.
#
# Needs: Podman (for building cross-architecture images and manifest lists), AWS CLI v2,
# python3, and credentials allowed to manage CloudFormation, ECR, ECS, Lambda, EC2 (VPC),
# CloudWatch Logs and IAM roles. Uses AWS_REGION (default eu-west-2). Takes 10-20 minutes,
# mostly pushing the Lambda base image layers.
set -euo pipefail
cd "$(dirname "$0")"
export AWS_REGION=${AWS_REGION:-eu-west-2}
STACK=atlas-arch-evidence
CLUSTER=atlas-evidence
OUT=$(mktemp -d)
ECS_TAGS=(ecs-amd64 ecs-arm64 ecs-index-arm64-only)
FUNCTIONS=(atlas-arch-lambda-amd64 atlas-arch-lambda-arm64)

cleanup() {
  set +e
  echo "== cleanup"
  for fn in "${FUNCTIONS[@]}" atlas-arch-lambda-index atlas-arch-lambda-index-v2s2; do
    aws lambda delete-function --function-name "$fn" >/dev/null 2>&1 && echo "deleted function $fn"
    aws logs delete-log-group --log-group-name "/aws/lambda/$fn" >/dev/null 2>&1 && echo "deleted log group /aws/lambda/$fn"
  done
  # list-task-definitions --family-prefix matches the whole family name, so use exact names.
  for tag in "${ECS_TAGS[@]}"; do
    for arn in $(aws ecs list-task-definitions --family-prefix "atlas-arch-${tag}" --status ACTIVE --query 'taskDefinitionArns[]' --output text); do
      aws ecs deregister-task-definition --task-definition "$arn" >/dev/null
      aws ecs delete-task-definitions --task-definitions "$arn" >/dev/null && echo "deleted $arn"
    done
  done
  aws cloudformation delete-stack --stack-name "$STACK"   # the ECR repository is emptied on delete
  aws cloudformation wait stack-delete-complete --stack-name "$STACK" && echo "stack $STACK deleted"
  echo "Results kept in $OUT"
}
trap cleanup EXIT

echo "== building images"
for arch in amd64 arm64; do
  podman build -q --platform "linux/${arch}" -t "localhost/orders-api:${arch}" app/orders-api >/dev/null
  podman build -q --platform "linux/${arch}" -t "localhost/orders-fn:${arch}" app/orders-fn >/dev/null
done

echo "== deploying $STACK in $AWS_REGION"
aws cloudformation deploy --stack-name "$STACK" --template-file stack.yaml --capabilities CAPABILITY_IAM --tags project=container-atlas
out() { aws cloudformation describe-stacks --stack-name "$STACK" --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text; }
REPO=$(out RepositoryUri); EXEC_ROLE=$(out ExecutionRoleArn); FN_ROLE=$(out LambdaRoleArn)
SUBNET=$(out SubnetId); SG=$(out SecurityGroupId)

echo "== pushing images"
aws ecr get-login-password | podman login --username AWS --password-stdin "${REPO%%/*}" >/dev/null
for arch in amd64 arm64; do
  podman push -q "localhost/orders-api:${arch}" "${REPO}:ecs-${arch}"
  podman push -q "localhost/orders-fn:${arch}" "${REPO}:lambda-${arch}"
done
index() {  # index <name> <format> <image>...
  local name=$1 format=$2; shift 2
  podman manifest rm "localhost/${name}" >/dev/null 2>&1 || true
  podman manifest create "localhost/${name}" >/dev/null
  for img in "$@"; do podman manifest add "localhost/${name}" "containers-storage:${img}" >/dev/null; done
  podman manifest push -q --all --format "$format" "localhost/${name}" "${REPO}:${name}"
}
index ecs-index-arm64-only oci localhost/orders-api:arm64
index lambda-index oci localhost/orders-fn:arm64 localhost/orders-fn:amd64
index lambda-index-v2s2 v2s2 localhost/orders-fn:arm64 localhost/orders-fn:amd64
aws ecr describe-images --repository-name atlas-evidence/orders-api \
  --query 'imageDetails[?imageTags].[imageTags[0],imageManifestMediaType]' --output text | sort | tee "$OUT/images.txt"

echo "== ECS: X86_64 Fargate tasks"
declare -A TASK
for tag in "${ECS_TAGS[@]}"; do
  fam="atlas-arch-${tag}"
  cat > "$OUT/td-${tag}.json" <<JSON
{"family":"${fam}","requiresCompatibilities":["FARGATE"],"networkMode":"awsvpc","cpu":"256","memory":"512",
 "runtimePlatform":{"cpuArchitecture":"X86_64","operatingSystemFamily":"LINUX"},
 "executionRoleArn":"${EXEC_ROLE}","tags":[{"key":"project","value":"container-atlas"}],
 "containerDefinitions":[{"name":"orders-api","image":"${REPO}:${tag}","essential":true,
   "logConfiguration":{"logDriver":"awslogs","options":{"awslogs-group":"/container-atlas/evidence","awslogs-region":"${AWS_REGION}","awslogs-stream-prefix":"${fam}"}}}]}
JSON
  aws ecs register-task-definition --cli-input-json "file://$OUT/td-${tag}.json" >/dev/null
  TASK[$tag]=$(aws ecs run-task --cluster "$CLUSTER" --launch-type FARGATE --task-definition "$fam" \
    --network-configuration "awsvpcConfiguration={subnets=[$SUBNET],securityGroups=[$SG],assignPublicIp=ENABLED}" \
    --tags key=project,value=container-atlas --query 'tasks[0].taskArn' --output text)
done
aws ecs wait tasks-stopped --cluster "$CLUSTER" --tasks "${TASK[@]}"
aws ecs describe-tasks --cluster "$CLUSTER" --tasks "${TASK[@]}" --output json > "$OUT/ecs.json"
python3 -I - "$OUT/ecs.json" <<'PY'
import json, sys
for t in json.load(open(sys.argv[1]))["tasks"]:
    c = t["containers"][0]
    print(f"{t['taskDefinitionArn'].split('/')[-1]}: stopCode={t.get('stopCode')} exitCode={c.get('exitCode')}")
    print(f"    stoppedReason={t.get('stoppedReason')!r}")
PY
for tag in "${ECS_TAGS[@]}"; do
  echo "-- logs atlas-arch-${tag}:"
  aws logs filter-log-events --log-group-name /container-atlas/evidence --log-stream-name-prefix "atlas-arch-${tag}/" \
    --query 'events[].message' --output text | tr '\t' '\n'
done

echo "== Lambda: x86_64 functions"
for tag in lambda-amd64 lambda-arm64 lambda-index lambda-index-v2s2; do
  fn="atlas-arch-${tag}"
  echo "-- create $fn from image ${tag}"
  if aws lambda create-function --function-name "$fn" --package-type Image --code "ImageUri=${REPO}:${tag}" \
      --role "$FN_ROLE" --architectures x86_64 --timeout 10 --tags project=container-atlas >/dev/null 2>"$OUT/create-${tag}.err"; then
    aws lambda wait function-active-v2 --function-name "$fn"
    aws lambda invoke --function-name "$fn" --payload '{}' --cli-binary-format raw-in-base64-out "$OUT/invoke-${tag}.json" \
      --query '{StatusCode:StatusCode,FunctionError:FunctionError}' --output text
    echo "response: $(cat "$OUT/invoke-${tag}.json")"
  else
    grep -o 'An error occurred.*' "$OUT/create-${tag}.err"
  fi
done
