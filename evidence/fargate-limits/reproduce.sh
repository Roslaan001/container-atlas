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
  # DeleteTaskDefinitions takes at most 10 at a time.
  for ((i = 0; i < ${#REVISIONS[@]}; i += 10)); do
    aws ecs delete-task-definitions --task-definitions $(printf "$FAMILY:%s " "${REVISIONS[@]:i:10}") >/dev/null
  done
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
echo "== 32 vCPU"
try 32768 61440; try 32768 122880; try 32768 249856; try 32768 65536
echo "== Every pair in AWS's size table (quiet unless refused)"
ok=0; refused=0; TRY_OUT=$(mktemp)
pairs() { local c=$1 from=$2 to=$3 step=$4; for ((m=from; m<=to; m+=step)); do echo "$c $m"; done; }
while read -r c m; do
  try $c $m > "$TRY_OUT"; r=$(<"$TRY_OUT")   # not $(try …): a subshell would lose the revision for cleanup
  case $r in *accepted) ok=$((ok+1));; *) refused=$((refused+1)); echo "$r";; esac
done < <(echo "256 512"; echo "256 1024"; echo "256 2048"; pairs 512 1024 4096 1024; pairs 1024 2048 8192 1024
         pairs 2048 4096 16384 1024; pairs 4096 8192 30720 1024; pairs 8192 16384 61440 4096; pairs 16384 32768 122880 8192
         echo "32768 61440"; echo "32768 122880"; echo "32768 249856")
echo "accepted $ok of $((ok+refused)) pairs from the table"
echo "== Container settings"
try 256 512 ',"privileged":true'
try 256 512 ',"resourceRequirements":[{"type":"GPU","value":"1"}]'
try 256 512 ',"linuxParameters":{"capabilities":{"add":["SYS_ADMIN"]}}'
