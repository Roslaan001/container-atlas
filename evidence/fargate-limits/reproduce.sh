#!/usr/bin/env bash
# Registers ECS task definitions that require Fargate, to record which CPU and memory pairs and which
# container settings Fargate accepts. AWS validates these at registration, so no task ever runs.
#
# COST: nothing. Registering a task definition is free, and every one that registers is deregistered and
# deleted at the end, including on failure.
# Needs: AWS CLI v2. Uses AWS_REGION (default eu-west-2).
set -uo pipefail
export AWS_REGION=${AWS_REGION:-eu-west-2}
FAMILY=atlas-fargate-limits
REVISIONS=()
cleanup() {
  echo "== cleanup"
  for r in "${REVISIONS[@]}"; do aws ecs deregister-task-definition --task-definition "$FAMILY:$r" >/dev/null; done
  [ ${#REVISIONS[@]} -gt 0 ] && aws ecs delete-task-definitions --task-definitions $(printf "$FAMILY:%s " "${REVISIONS[@]}") >/dev/null
  echo "active $FAMILY definitions left: $(aws ecs list-task-definitions --family-prefix $FAMILY --status ACTIVE --query 'length(taskDefinitionArns)')"
}
trap cleanup EXIT

try() {
  local cpu=$1 mem=$2 extra=${3:-}
  local td="{\"family\":\"$FAMILY\",\"networkMode\":\"awsvpc\",\"requiresCompatibilities\":[\"FARGATE\"],\"cpu\":\"$cpu\",\"memory\":\"$mem\",
    \"containerDefinitions\":[{\"name\":\"app\",\"image\":\"public.ecr.aws/docker/library/busybox:stable\",\"essential\":true$extra}]}"
  local out
  if out=$(aws ecs register-task-definition --cli-input-json "$td" --query taskDefinition.revision --output text 2>&1); then
    REVISIONS+=("$out"); echo "cpu=$cpu memory=$mem${extra:+ $extra}: accepted"
  else
    echo "cpu=$cpu memory=$mem${extra:+ $extra}: ${out##*operation: }"
  fi
}

echo "== $(date -u +%FT%TZ) $AWS_REGION, $(aws --version 2>&1 | cut -d' ' -f1)"
echo "== CPU and memory pairs"
try 256 512; try 256 4096; try 512 1024; try 1024 1536; try 2048 3072; try 4096 30720; try 16384 122880; try 16384 131072; try 300 512
echo "== Container settings"
try 256 512 ',"privileged":true'
try 256 512 ',"resourceRequirements":[{"type":"GPU","value":"1"}]'
try 256 512 ',"linuxParameters":{"capabilities":{"add":["SYS_ADMIN"]}}'
