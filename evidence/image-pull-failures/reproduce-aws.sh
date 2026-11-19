#!/usr/bin/env bash
# Reproduces the evidence for the "Image pull failures" incident on ECS Fargate.
#
# COST: a few US cents. It pushes a ~17 MB image to a temporary ECR repository and runs four
# short 0.25 vCPU / 512 MiB Fargate tasks. The VPC has an internet gateway but no NAT gateway,
# no VPC endpoints and no load balancer. Everything is deleted when the script exits,
# including on failure. Takes about 10 minutes, mostly waiting for the network timeout case.
#
# Needs: Podman or Docker, AWS CLI v2, python3, and credentials allowed to manage
# CloudFormation, ECR, ECS, EC2 (VPC), CloudWatch Logs and IAM roles. Uses AWS_REGION
# (default eu-west-2).
set -euo pipefail
cd "$(dirname "$0")"
export AWS_REGION=${AWS_REGION:-eu-west-2}
STACK=atlas-pull-evidence
CLUSTER=atlas-pull-evidence
RT=${RUNTIME:-$(command -v podman || command -v docker)}
OUT=$(mktemp -d)
CASES=(control wrong-tag empty-role private-subnet)

cleanup() {
  set +e
  echo "== cleanup"
  for c in "${CASES[@]}"; do
    for arn in $(aws ecs list-task-definitions --family-prefix "atlas-pull-${c}" --status ACTIVE --query 'taskDefinitionArns[]' --output text); do
      aws ecs deregister-task-definition --task-definition "$arn" >/dev/null
      aws ecs delete-task-definitions --task-definitions "$arn" >/dev/null && echo "deleted $arn"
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
REPO=$(out RepositoryUri); ROLE=$(out ExecutionRoleArn); EMPTY_ROLE=$(out EmptyExecutionRoleArn)
PUBLIC=$(out PublicSubnetId); PRIVATE=$(out PrivateSubnetId); SG=$(out SecurityGroupId)

echo "== building and pushing ${REPO}:1.4.2"
"$RT" build -q --platform linux/amd64 -t localhost/pull-orders-api:1.4.2 app/orders-api >/dev/null
aws ecr get-login-password | "$RT" login --username AWS --password-stdin "${REPO%%/*}" >/dev/null
"$RT" push -q localhost/pull-orders-api:1.4.2 "${REPO}:1.4.2"

# case -> image tag, execution role, subnet, public IP
declare -A TAG=([control]=1.4.2 [wrong-tag]=1.4.3 [empty-role]=1.4.2 [private-subnet]=1.4.2)
declare -A EXEC=([control]=$ROLE [wrong-tag]=$ROLE [empty-role]=$EMPTY_ROLE [private-subnet]=$ROLE)
declare -A NET=([control]="$PUBLIC ENABLED" [wrong-tag]="$PUBLIC ENABLED" [empty-role]="$PUBLIC ENABLED" [private-subnet]="$PRIVATE DISABLED")

echo "== running tasks"
declare -A TASK
for c in "${CASES[@]}"; do
  fam="atlas-pull-${c}"
  cat > "$OUT/td-${c}.json" <<JSON
{"family":"${fam}","requiresCompatibilities":["FARGATE"],"networkMode":"awsvpc","cpu":"256","memory":"512",
 "runtimePlatform":{"cpuArchitecture":"X86_64","operatingSystemFamily":"LINUX"},
 "executionRoleArn":"${EXEC[$c]}","tags":[{"key":"project","value":"container-atlas"}],
 "containerDefinitions":[{"name":"orders-api","image":"${REPO}:${TAG[$c]}","essential":true,
   "logConfiguration":{"logDriver":"awslogs","options":{"awslogs-group":"/container-atlas/pull-evidence","awslogs-region":"${AWS_REGION}","awslogs-stream-prefix":"${fam}"}}}]}
JSON
  aws ecs register-task-definition --cli-input-json "file://$OUT/td-${c}.json" >/dev/null
  read -r subnet pip <<<"${NET[$c]}"
  TASK[$c]=$(aws ecs run-task --cluster "$CLUSTER" --launch-type FARGATE --task-definition "$fam" \
    --network-configuration "awsvpcConfiguration={subnets=[$subnet],securityGroups=[$SG],assignPublicIp=$pip}" \
    --tags key=project,value=container-atlas --query 'tasks[0].taskArn' --output text)
  echo "$c -> ${TASK[$c]##*/}"
done

echo "== waiting for all tasks to stop (the private subnet case takes several minutes)"
until [ "$(aws ecs describe-tasks --cluster "$CLUSTER" --tasks "${TASK[@]}" --query "length(tasks[?lastStatus!='STOPPED'])" --output text)" = "0" ]; do sleep 20; done
aws ecs describe-tasks --cluster "$CLUSTER" --tasks "${TASK[@]}" --output json > "$OUT/tasks.json"

echo "== results"
python3 -I - "$OUT/tasks.json" <<'PY'
import json, sys
from datetime import datetime
for t in json.load(open(sys.argv[1]))["tasks"]:
    c = t["containers"][0]
    start = datetime.fromisoformat(str(t["createdAt"])); stop = datetime.fromisoformat(str(t["stoppedAt"]))
    print(f"{t['taskDefinitionArn'].split('/')[-1]}  ({(stop - start).total_seconds():.0f}s from createdAt to stoppedAt)")
    print(f"  stopCode:      {t.get('stopCode')}")
    print(f"  stoppedReason: {t.get('stoppedReason')}")
    print(f"  container:     exitCode={c.get('exitCode')} reason={c.get('reason')!r}")
PY
echo "-- control task logs:"
aws logs filter-log-events --log-group-name /container-atlas/pull-evidence --log-stream-name-prefix atlas-pull-control/ \
  --query 'events[].message' --output text | tr '\t' '\n'
