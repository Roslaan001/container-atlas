#!/usr/bin/env bash
# Why do four workers use more CPU time than four times one worker? Runs every case inside ONE Fargate task,
# so they all share the same processor: 1, 2 and 4 workers spread over both visible CPUs, then 2 and 4
# workers pinned to a single CPU. It also prints the CPU topology, to show whether the two CPUs a task sees
# are two hyperthreads of one physical core.
#
# COST: about one US cent. One 1-vCPU Fargate task for about a minute, a VPC with an internet gateway only,
# deleted when the script exits. Needs: AWS CLI v2, python3. AWS_REGION defaults to eu-west-2.
set -euo pipefail
cd "$(dirname "$0")"
export AWS_REGION=${AWS_REGION:-eu-west-2}
STACK=atlas-cpu-workers; CLUSTER=atlas-cpu-evidence; FAMILY=atlas-cpu-workers
REPEATS=${REPEATS:-3}; OUT=$(mktemp -d)
cleanup() {
  set +e; echo "== cleanup"
  for arn in $(aws ecs list-task-definitions --family-prefix $FAMILY --status ACTIVE --query 'taskDefinitionArns[]' --output text); do
    aws ecs deregister-task-definition --task-definition "$arn" >/dev/null; aws ecs delete-task-definitions --task-definitions "$arn" >/dev/null
  done
  aws cloudformation delete-stack --stack-name $STACK
  aws cloudformation wait stack-delete-complete --stack-name $STACK && echo "stack $STACK deleted"
}
trap cleanup EXIT

echo "== $(date -u +%FT%TZ) $AWS_REGION, $(aws --version 2>&1 | cut -d' ' -f1)"
aws cloudformation deploy --stack-name $STACK --template-file stack.yaml --capabilities CAPABILITY_IAM --tags project=container-atlas >/dev/null
out() { aws cloudformation describe-stacks --stack-name $STACK --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text; }
SUBNET=$(out SubnetId); SG=$(out SecurityGroupId); ROLE=$(out ExecutionRoleArn)
CODE=$(python3 -I -c 'import json; print(json.dumps(open("app/work.py").read()))')
# Each case is "WORKERS PIN"; PIN=0 means no pinning.
SCRIPT='echo nproc=$(nproc); grep -m1 "model name" /proc/cpuinfo
for c in /sys/devices/system/cpu/cpu[0-9]*; do echo "$(basename $c): core $(cat $c/topology/core_id) siblings $(cat $c/topology/thread_siblings_list)"; done
for case in "1 0" "2 0" "4 0" "2 1" "4 1"; do set -- $case
  for i in $(seq 1 '"$REPEATS"'); do WORKERS=$1 PIN=$2 python -c "$WORK"; done; done'
cat > "$OUT/td.json" <<JSON
{"family":"$FAMILY","requiresCompatibilities":["FARGATE"],"networkMode":"awsvpc","cpu":"1024","memory":"2048",
 "runtimePlatform":{"cpuArchitecture":"X86_64","operatingSystemFamily":"LINUX"},"executionRoleArn":"$ROLE",
 "tags":[{"key":"project","value":"container-atlas"}],
 "containerDefinitions":[{"name":"work","image":"public.ecr.aws/docker/library/python:3.13-alpine","essential":true,
   "command":["sh","-c",$(python3 -I -c 'import json,sys; print(json.dumps(sys.argv[1]))' "$SCRIPT")],
   "environment":[{"name":"WORK","value":$CODE}],
   "logConfiguration":{"logDriver":"awslogs","options":{"awslogs-group":"/container-atlas/cpu-evidence","awslogs-region":"$AWS_REGION","awslogs-stream-prefix":"$FAMILY"}}}]}
JSON
aws ecs register-task-definition --cli-input-json "file://$OUT/td.json" >/dev/null
TASK=$(aws ecs run-task --cluster $CLUSTER --launch-type FARGATE --task-definition $FAMILY \
  --network-configuration "awsvpcConfiguration={subnets=[$SUBNET],securityGroups=[$SG],assignPublicIp=ENABLED}" \
  --tags key=project,value=container-atlas --query 'tasks[0].taskArn' --output text)
aws ecs wait tasks-stopped --cluster $CLUSTER --tasks "$TASK"
echo "== One 1-vCPU task; exit code $(aws ecs describe-tasks --cluster $CLUSTER --tasks "$TASK" --query 'tasks[0].containers[0].exitCode' --output text)"
aws logs filter-log-events --log-group-name /container-atlas/cpu-evidence --log-stream-name-prefix "$FAMILY/" --query 'events[].message' --output text | tr '\t' '\n'
