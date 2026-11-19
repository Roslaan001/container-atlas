#!/usr/bin/env bash
# Measures how Fargate task CPU sizes limit a fixed amount of CPU work.
#
# COST: a few US cents. Sixteen short one-off Fargate tasks (0.25 to 2 vCPU), each running for
# seconds. VPC with an internet gateway only. Everything is deleted when the script exits.
#
# Needs: AWS CLI v2, python3, and credentials allowed to manage CloudFormation, ECS, EC2 (VPC),
# CloudWatch Logs and IAM roles. AWS_REGION defaults to eu-west-2.
set -euo pipefail
cd "$(dirname "$0")"
export AWS_REGION=${AWS_REGION:-eu-west-2}
STACK=atlas-cpu-evidence
CLUSTER=atlas-cpu-evidence
OUT=$(mktemp -d)
# family -> "task cpu  task memory  workers"
declare -A CASE=(
  [atlas-cpu-256-w1]="256 512 1"   [atlas-cpu-512-w1]="512 1024 1"
  [atlas-cpu-1024-w1]="1024 2048 1" [atlas-cpu-1024-w4]="1024 2048 4"
  [atlas-cpu-2048-w4]="2048 4096 4"
)
REPEATS=${REPEATS:-3}

cleanup() {
  set +e; echo "== cleanup"
  for f in "${!CASE[@]}"; do
    for arn in $(aws ecs list-task-definitions --family-prefix "$f" --status ACTIVE --query 'taskDefinitionArns[]' --output text); do
      aws ecs deregister-task-definition --task-definition "$arn" >/dev/null
      aws ecs delete-task-definitions --task-definitions "$arn" >/dev/null && echo "deleted $arn"
    done
  done
  aws cloudformation delete-stack --stack-name "$STACK"
  aws cloudformation wait stack-delete-complete --stack-name "$STACK" && echo "stack $STACK deleted"
  echo "Results kept in $OUT"
}
trap cleanup EXIT

aws cloudformation deploy --stack-name "$STACK" --template-file stack.yaml --capabilities CAPABILITY_IAM --tags project=container-atlas
out() { aws cloudformation describe-stacks --stack-name "$STACK" --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text; }
SUBNET=$(out SubnetId); SG=$(out SecurityGroupId); ROLE=$(out ExecutionRoleArn)
CODE=$(python3 -I -c 'import json,sys; print(json.dumps(open("app/work.py").read()))')

TASKS=()
for f in "${!CASE[@]}"; do
  read -r cpu mem workers <<<"${CASE[$f]}"
  cat > "$OUT/$f.json" <<JSON
{"family":"$f","requiresCompatibilities":["FARGATE"],"networkMode":"awsvpc","cpu":"$cpu","memory":"$mem",
 "runtimePlatform":{"cpuArchitecture":"X86_64","operatingSystemFamily":"LINUX"},"executionRoleArn":"$ROLE",
 "tags":[{"key":"project","value":"container-atlas"}],
 "containerDefinitions":[{"name":"work","image":"public.ecr.aws/docker/library/python:3.13-alpine","essential":true,
   "command":["sh","-c","echo nproc=\$(nproc); grep -m1 'model name' /proc/cpuinfo; head -3 /proc/self/cgroup; for i in \$(seq 1 $REPEATS); do python -c \"\$WORK\"; done"],
   "environment":[{"name":"WORKERS","value":"$workers"},{"name":"WORK","value":$CODE}],
   "logConfiguration":{"logDriver":"awslogs","options":{"awslogs-group":"/container-atlas/cpu-evidence","awslogs-region":"$AWS_REGION","awslogs-stream-prefix":"$f"}}}]}
JSON
  aws ecs register-task-definition --cli-input-json "file://$OUT/$f.json" >/dev/null
  TASKS+=("$(aws ecs run-task --cluster "$CLUSTER" --launch-type FARGATE --task-definition "$f" \
    --network-configuration "awsvpcConfiguration={subnets=[$SUBNET],securityGroups=[$SG],assignPublicIp=ENABLED}" \
    --tags key=project,value=container-atlas --query 'tasks[0].taskArn' --output text)")
done
aws ecs wait tasks-stopped --cluster "$CLUSTER" --tasks "${TASKS[@]}"
aws ecs describe-tasks --cluster "$CLUSTER" --tasks "${TASKS[@]}" --query 'tasks[].[taskDefinitionArn,cpu,containers[0].exitCode]' --output text
for f in $(printf '%s\n' "${!CASE[@]}" | sort); do
  echo "-- $f (${CASE[$f]})"
  aws logs filter-log-events --log-group-name /container-atlas/cpu-evidence --log-stream-name-prefix "$f/" --query 'events[].message' --output text | tr '\t' '\n'
done
