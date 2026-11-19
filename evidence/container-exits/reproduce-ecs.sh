#!/usr/bin/env bash
# Reproduces the ECS evidence for the "container exits immediately" incident and the exit codes
# lesson on AWS Fargate.
#
# COST: a few US cents. One-off 0.25 vCPU / 512 MiB tasks plus two small services that run for
# about ten minutes while ECS keeps replacing their tasks. VPC with an internet gateway only.
# Everything is deleted when the script exits, including on failure.
#
# Needs: AWS CLI v2, python3, credentials allowed to manage CloudFormation, ECS, EC2 (VPC),
# CloudWatch Logs and IAM roles. Uses AWS_REGION (default eu-west-2). Takes about 15 minutes.
set -euo pipefail
cd "$(dirname "$0")"
export AWS_REGION=${AWS_REGION:-eu-west-2}
STACK=atlas-exits-evidence
CLUSTER=atlas-evidence
OUT=$(mktemp -d)
FAMILIES=(atlas-exit-missing-env atlas-exit-success atlas-exit-typo atlas-exit-not-executable)
SERVICES=(atlas-svc-exits-zero atlas-svc-missing-env)

cleanup() {
  set +e
  echo "== cleanup"
  for s in "${SERVICES[@]}"; do
    aws ecs delete-service --cluster "$CLUSTER" --service "$s" --force >/dev/null 2>&1 && echo "deleting service $s"
  done
  aws ecs wait services-inactive --cluster "$CLUSTER" --services "${SERVICES[@]}" 2>/dev/null
  for f in "${FAMILIES[@]}"; do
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
NET="awsvpcConfiguration={subnets=[$SUBNET],securityGroups=[$SG],assignPublicIp=ENABLED}"

python3 -I - "$ROLE" "$AWS_REGION" "$OUT" <<'PY'
import json, sys
role, region, out = sys.argv[1:]
img = "public.ecr.aws/docker/library/python:3.13-alpine"
code = open("app/billing_sync.py").read()
cases = {
    "atlas-exit-missing-env": {"command": ["python", "-c", code]},
    "atlas-exit-success": {"command": ["python", "-c", code],
                           "environment": [{"name": "DATABASE_URL", "value": "postgres://app:example@db.internal:5432/billing"}]},
    "atlas-exit-typo": {"command": ["pyhton", "-c", code]},
    # /etc/passwd exists in every image and is not executable: the same failure as an
    # entrypoint script committed without the executable bit.
    "atlas-exit-not-executable": {"entryPoint": ["/etc/passwd"]},
}
for fam, extra in cases.items():
    c = {"name": "billing-sync", "image": img, "essential": True,
         "logConfiguration": {"logDriver": "awslogs", "options": {
             "awslogs-group": "/container-atlas/evidence", "awslogs-region": region, "awslogs-stream-prefix": fam}}}
    c.update(extra)
    json.dump({"family": fam, "requiresCompatibilities": ["FARGATE"], "networkMode": "awsvpc",
               "cpu": "256", "memory": "512",
               "runtimePlatform": {"cpuArchitecture": "X86_64", "operatingSystemFamily": "LINUX"},
               "executionRoleArn": role, "containerDefinitions": [c],
               "tags": [{"key": "project", "value": "container-atlas"}]}, open(f"{out}/{fam}.json", "w"))
PY
for f in "${FAMILIES[@]}"; do aws ecs register-task-definition --cli-input-json "file://$OUT/$f.json" >/dev/null; done

echo "== one-off tasks"
TASKS=()
for f in "${FAMILIES[@]}"; do
  TASKS+=("$(aws ecs run-task --cluster "$CLUSTER" --launch-type FARGATE --task-definition "$f" --network-configuration "$NET" \
    --tags key=project,value=container-atlas --query 'tasks[0].taskArn' --output text)")
done

echo "== services (desired count 1, circuit breaker on, no rollback target)"
svc() {  # svc <name> <family>
  aws ecs create-service --cluster "$CLUSTER" --service-name "$1" --task-definition "$2" --desired-count 1 \
    --launch-type FARGATE --network-configuration "$NET" \
    --deployment-configuration 'deploymentCircuitBreaker={enable=true,rollback=true}' \
    --tags key=project,value=container-atlas >/dev/null
}
svc atlas-svc-exits-zero atlas-exit-success
svc atlas-svc-missing-env atlas-exit-missing-env

aws ecs wait tasks-stopped --cluster "$CLUSTER" --tasks "${TASKS[@]}"
aws ecs describe-tasks --cluster "$CLUSTER" --tasks "${TASKS[@]}" --output json > "$OUT/tasks.json"
python3 -I - "$OUT/tasks.json" <<'PY'
import json, sys
for t in json.load(open(sys.argv[1]))["tasks"]:
    c = t["containers"][0]
    print(f"{t['taskDefinitionArn'].split('/')[-1]}")
    print(f"  stopCode={t.get('stopCode')}  stoppedReason={t.get('stoppedReason')!r}")
    print(f"  container exitCode={c.get('exitCode')}  reason={c.get('reason')!r}")
PY
for f in "${FAMILIES[@]}"; do
  echo "-- logs $f:"
  aws logs filter-log-events --log-group-name /container-atlas/evidence --log-stream-name-prefix "$f/" \
    --query 'events[].message' --output text | tr '\t' '\n' | head -12
done

echo "== watching services for 12 minutes"
for i in $(seq 1 24); do
  sleep 30
  for s in "${SERVICES[@]}"; do
    echo "[$((i*30))s] $s $(aws ecs describe-services --cluster "$CLUSTER" --services "$s" \
      --query 'services[0].[runningCount,desiredCount,deployments[0].rolloutState,deployments[0].failedTasks]' --output text)"
  done
done
for s in "${SERVICES[@]}"; do
  echo "-- events $s (oldest first):"
  aws ecs describe-services --cluster "$CLUSTER" --services "$s" --query 'services[0].events[].[createdAt,message]' --output text | sort | cut -c1-220
  echo "-- deployments $s:"
  aws ecs describe-services --cluster "$CLUSTER" --services "$s" --query 'services[0].deployments[].[status,rolloutState,rolloutStateReason,failedTasks]' --output text
  echo "-- stopped tasks $s:"
  st=$(aws ecs list-tasks --cluster "$CLUSTER" --service-name "$s" --desired-status STOPPED --query 'taskArns' --output text)
  [ -n "$st" ] && aws ecs describe-tasks --cluster "$CLUSTER" --tasks $st --query 'tasks[].[stopCode,stoppedReason,containers[0].exitCode]' --output text | sort | uniq -c
done
