#!/usr/bin/env bash
# Measures how Amazon ECS on Fargate enforces task-level and container-level memory settings.
#
# COST: a few US cents. Five Fargate tasks of 0.25 vCPU / 512 MiB for one to two minutes each, a VPC
# with an internet gateway (no NAT gateway, no load balancer) and a log group with 1-day retention.
# Everything is deleted at the end, including on failure.
#
# Needs: AWS CLI v2, python3. Uses AWS_REGION (default eu-west-2).
set -euo pipefail
cd "$(dirname "$0")"
export AWS_REGION=${AWS_REGION:-eu-west-2}
STACK=atlas-ecs-memory
CLUSTER=atlas-memory
LOGS=/container-atlas/ecs-memory
OUT=${OUT:-$(mktemp -d)}; mkdir -p "$OUT"
FAMILIES=(atlas-mem-hard-128 atlas-mem-task-only atlas-mem-soft-128 atlas-mem-two-containers atlas-mem-hard-and-soft)

cleanup() {
  echo "== cleanup"
  for f in "${FAMILIES[@]}" atlas-mem-invalid-container atlas-mem-invalid-fargate; do
    for arn in $(aws ecs list-task-definitions --family-prefix "$f" --status ACTIVE --query 'taskDefinitionArns[]' --output text); do
      aws ecs deregister-task-definition --task-definition "$arn" >/dev/null
      aws ecs delete-task-definitions --task-definitions "$arn" >/dev/null || true
    done
  done
  aws cloudformation delete-stack --stack-name "$STACK"
  aws cloudformation wait stack-delete-complete --stack-name "$STACK" && echo "stack $STACK deleted"
  echo "Results kept in $OUT"
}
trap cleanup EXIT

echo "== deploying $STACK in $AWS_REGION"
aws cloudformation deploy --stack-name "$STACK" --template-file stack.yaml --capabilities CAPABILITY_IAM --tags project=container-atlas >/dev/null
out() { aws cloudformation describe-stacks --stack-name "$STACK" --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text; }
SUBNET=$(out SubnetId); SG=$(out SecurityGroupId); ROLE=$(out ExecutionRoleArn)

echo "== writing task definitions"
python3 -I - "$ROLE" "$AWS_REGION" "$OUT" "$LOGS" <<'PY'
import json, sys
role, region, out, logs = sys.argv[1:]
img = "public.ecr.aws/docker/library/python:3.13-alpine"
src = lambda f: open(f"app/{f}").read()
def c(name, code, family, env=None, **limits):
    d = {"name": name, "image": img, "essential": True, "command": ["python", "-c", code],
         "environment": [{"name": k, "value": v} for k, v in (env or {}).items()],
         "logConfiguration": {"logDriver": "awslogs", "options": {
             "awslogs-group": logs, "awslogs-region": region, "awslogs-stream-prefix": family}}}
    d.update(limits)
    return d
def td(family, containers, cpu="256", memory="512"):
    json.dump({"family": family, "requiresCompatibilities": ["FARGATE"], "networkMode": "awsvpc",
               "cpu": cpu, "memory": memory,
               "runtimePlatform": {"cpuArchitecture": "X86_64", "operatingSystemFamily": "LINUX"},
               "executionRoleArn": role, "containerDefinitions": containers,
               "tags": [{"key": "project", "value": "container-atlas"}]},
              open(f"{out}/{family}.json", "w"))
W = src("worker.py"); S = src("sidecar.py"); big = {"BATCHES": "100"}   # tries to hold 800 MiB
td("atlas-mem-hard-128",       [c("worker", W, "atlas-mem-hard-128", big, memory=128)])
td("atlas-mem-task-only",      [c("worker", W, "atlas-mem-task-only", big)])
td("atlas-mem-soft-128",       [c("worker", W, "atlas-mem-soft-128", big, memoryReservation=128)])
td("atlas-mem-two-containers", [c("worker", W, "atlas-mem-two-containers", big),
                                c("sidecar", S, "atlas-mem-two-containers", memory=64)])
td("atlas-mem-hard-and-soft",  [c("worker", W, "atlas-mem-hard-and-soft", big, memory=256, memoryReservation=128)])
# Two that should be rejected: a container limit above the task's memory, and a size Fargate doesn't offer.
td("atlas-mem-invalid-container", [c("worker", W, "atlas-mem-invalid-container", memory=1024)])
td("atlas-mem-invalid-fargate",   [c("worker", W, "atlas-mem-invalid-fargate")], cpu="256", memory="4096")
PY

echo "== registering"
for f in "${FAMILIES[@]}"; do aws ecs register-task-definition --cli-input-json "file://$OUT/$f.json" >/dev/null; done
echo "-- container limit above task memory:"
aws ecs register-task-definition --cli-input-json "file://$OUT/atlas-mem-invalid-container.json" --query 'taskDefinition.taskDefinitionArn' --output text 2>&1 | tail -1 || true
echo "-- 0.25 vCPU with 4 GiB (not a Fargate size):"
aws ecs register-task-definition --cli-input-json "file://$OUT/atlas-mem-invalid-fargate.json" --query 'taskDefinition.taskDefinitionArn' --output text 2>&1 | tail -1 || true
if aws ecs describe-task-definition --task-definition atlas-mem-invalid-fargate >/dev/null 2>&1; then
  echo "-- it registered; running it:"
  aws ecs run-task --cluster "$CLUSTER" --launch-type FARGATE --task-definition atlas-mem-invalid-fargate \
    --network-configuration "awsvpcConfiguration={subnets=[$SUBNET],securityGroups=[$SG],assignPublicIp=ENABLED}" \
    --query '[failures,tasks[0].taskArn]' --output json 2>&1 | tail -3 || true
fi

echo "== running tasks"
declare -A TASK
for f in "${FAMILIES[@]}"; do
  TASK[$f]=$(aws ecs run-task --cluster "$CLUSTER" --launch-type FARGATE --task-definition "$f" \
    --network-configuration "awsvpcConfiguration={subnets=[$SUBNET],securityGroups=[$SG],assignPublicIp=ENABLED}" \
    --tags key=project,value=container-atlas --query 'tasks[0].taskArn' --output text)
done
aws ecs wait tasks-stopped --cluster "$CLUSTER" --tasks "${TASK[@]}"
aws ecs describe-tasks --cluster "$CLUSTER" --tasks "${TASK[@]}" --output json > "$OUT/described.json"
sleep 15   # let the last log lines arrive

echo "== results"
for f in "${FAMILIES[@]}"; do
  id=${TASK[$f]##*/}
  last=$(aws logs get-log-events --log-group-name "$LOGS" --log-stream-name "$f/worker/$id" \
    --query 'events[].message' --output text 2>/dev/null | tr '\t' '\n' | grep 'loaded batch' | tail -1)
  echo "$f: last line before the kill: ${last:-(none)}"
done
python3 -I - "$OUT/described.json" <<'PY'
import json, sys
for t in json.load(open(sys.argv[1]))["tasks"]:
    fam = t["taskDefinitionArn"].split("/")[-1]
    print(f"{fam:34} stopCode={t.get('stopCode')} stoppedReason={t.get('stoppedReason')!r}")
    for c in t["containers"]:
        print(f"    {c['name']:8} exitCode={c.get('exitCode')} reason={c.get('reason')!r}")
PY
