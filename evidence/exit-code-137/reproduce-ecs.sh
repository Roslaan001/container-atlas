#!/usr/bin/env bash
# Reproduces the ECS evidence for the "Exit code 137" incident on AWS Fargate.
#
# COST: a few US cents. It runs five 0.25 vCPU / 512 MiB Fargate tasks for about two minutes
# each, plus a VPC with an internet gateway (no NAT gateway, no load balancer) and a log group
# with 1-day retention. Everything is deleted at the end, including on failure.
#
# Needs: AWS CLI v2, python3, credentials allowed to manage CloudFormation, ECS, EC2 (VPC),
# CloudWatch Logs and IAM roles. Uses AWS_REGION (default eu-west-2).
set -euo pipefail
cd "$(dirname "$0")"
export AWS_REGION=${AWS_REGION:-eu-west-2}
STACK=atlas-ecs-evidence
CLUSTER=atlas-evidence
OUT=$(mktemp -d)
FAMILIES=(atlas-worker-container-limit atlas-worker-task-limit atlas-api-ignore-sigterm atlas-api-handler atlas-api-init)

cleanup() {
  echo "== cleanup"
  for f in "${FAMILIES[@]}"; do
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
aws cloudformation deploy --stack-name "$STACK" --template-file stack.yaml --capabilities CAPABILITY_IAM --tags project=container-atlas
out() { aws cloudformation describe-stacks --stack-name "$STACK" --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text; }
SUBNET=$(out SubnetId); SG=$(out SecurityGroupId); ROLE=$(out ExecutionRoleArn)

echo "== registering task definitions"
python3 -I - "$ROLE" "$AWS_REGION" "$OUT" <<'PY'
import json, sys
role, region, out = sys.argv[1:]
img = "public.ecr.aws/docker/library/python:3.13-alpine"
src = lambda f: open(f"app/{f}").read()
def td(family, code, env=None, extra=None):
    c = {"name": family.removeprefix("atlas-"), "image": img, "essential": True,
         "command": ["python", "-c", code],
         "environment": [{"name": k, "value": v} for k, v in (env or {}).items()],
         "logConfiguration": {"logDriver": "awslogs", "options": {
             "awslogs-group": "/container-atlas/evidence", "awslogs-region": region,
             "awslogs-stream-prefix": family}}}
    c.update(extra or {})
    json.dump({"family": family, "requiresCompatibilities": ["FARGATE"], "networkMode": "awsvpc",
               "cpu": "256", "memory": "512",
               "runtimePlatform": {"cpuArchitecture": "X86_64", "operatingSystemFamily": "LINUX"},
               "executionRoleArn": role, "containerDefinitions": [c],
               "tags": [{"key": "project", "value": "container-atlas"}]},
              open(f"{out}/{family}.json", "w"))
td("atlas-worker-container-limit", src("worker.py"), {"BATCHES": "40"}, {"memory": 128})
td("atlas-worker-task-limit", src("worker.py"), {"BATCHES": "100"})
td("atlas-api-ignore-sigterm", src("api-ignore-sigterm.py"), extra={"stopTimeout": 10})
td("atlas-api-handler", src("api-handler.py"), extra={"stopTimeout": 10})
td("atlas-api-init", src("api-ignore-sigterm.py"), extra={"stopTimeout": 10, "linuxParameters": {"initProcessEnabled": True}})
PY
for f in "${FAMILIES[@]}"; do aws ecs register-task-definition --cli-input-json "file://$OUT/$f.json" >/dev/null; done

echo "== running tasks"
declare -A TASK
for f in "${FAMILIES[@]}"; do
  TASK[$f]=$(aws ecs run-task --cluster "$CLUSTER" --launch-type FARGATE --task-definition "$f" \
    --network-configuration "awsvpcConfiguration={subnets=[$SUBNET],securityGroups=[$SG],assignPublicIp=ENABLED}" \
    --tags key=project,value=container-atlas --query 'tasks[0].taskArn' --output text)
done
API=("${TASK[atlas-api-ignore-sigterm]}" "${TASK[atlas-api-handler]}" "${TASK[atlas-api-init]}")
aws ecs wait tasks-running --cluster "$CLUSTER" --tasks "${API[@]}"
sleep 20  # let the applications start and print "api ready"
for t in "${API[@]}"; do aws ecs stop-task --cluster "$CLUSTER" --task "$t" --reason "Container Atlas evidence: simulated deployment stop" >/dev/null; done
aws ecs wait tasks-stopped --cluster "$CLUSTER" --tasks "${TASK[@]}"
aws ecs describe-tasks --cluster "$CLUSTER" --tasks "${TASK[@]}" --output json > "$OUT/described.json"

echo "== results"
python3 -I - "$OUT/described.json" <<'PY'
import json, sys
from datetime import datetime
for t in json.load(open(sys.argv[1]))["tasks"]:
    c = t["containers"][0]
    line = f"{t['taskDefinitionArn'].split('/')[-1]:34} stopCode={t.get('stopCode')} exitCode={c.get('exitCode')} containerReason={c.get('reason')!r}"
    if t.get("stopCode") == "UserInitiated":
        d = datetime.fromisoformat(str(t["executionStoppedAt"])) - datetime.fromisoformat(str(t["stoppingAt"]))
        line += f" stop={d.total_seconds():.1f}s"
    print(line)
PY
