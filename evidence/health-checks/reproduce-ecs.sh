#!/usr/bin/env bash
# Reproduces the evidence for the "service never becomes stable" incident and the health checks
# lesson on ECS Fargate behind an Application Load Balancer.
#
# COST: well under US$0.50. One ALB (about US$0.03 per hour) and seven 0.25 vCPU / 512 MiB Fargate
# services for about 20 minutes. No NAT gateway. Everything is deleted when the script exits,
# including on failure.
#
# Needs: AWS CLI v2, python3, dig, curl, and credentials allowed to manage CloudFormation, ECS,
# EC2 (VPC), Elastic Load Balancing, CloudWatch Logs and IAM roles. AWS_REGION defaults to eu-west-2.
set -euo pipefail
cd "$(dirname "$0")"
export AWS_REGION=${AWS_REGION:-eu-west-2}
STACK=atlas-hc-evidence
CLUSTER=atlas-hc-evidence
OUT=$(mktemp -d)
CASES=(control wrong-path blocked slow slow-grace container-hc container-hc-fixed)
WATCH_SECONDS=${WATCH_SECONDS:-900}

cleanup() {
  set +e
  echo "== cleanup"
  for c in "${CASES[@]}"; do aws ecs delete-service --cluster "$CLUSTER" --service "hc-$c" --force >/dev/null 2>&1; done
  aws ecs wait services-inactive --cluster "$CLUSTER" --services $(printf 'hc-%s ' "${CASES[@]}") 2>/dev/null
  for c in "${CASES[@]}"; do
    for arn in $(aws ecs list-task-definitions --family-prefix "atlas-hc-$c" --status ACTIVE --query 'taskDefinitionArns[]' --output text); do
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
SUBNETS=$(out Subnets); TASK_SG=$(out TaskSg); LOCKED_SG=$(out LockedSg); ROLE=$(out ExecutionRoleArn); ALB=$(out AlbDns)

python3 -I - "$ROLE" "$AWS_REGION" "$OUT" <<'PY'
import json, sys
role, region, out = sys.argv[1:]
img = "public.ecr.aws/docker/library/python:3.13-alpine"
code = open("app/orders_api.py").read()
curl_check = ["CMD-SHELL", "curl -f http://localhost:8080/healthz || exit 1"]
py_check = ["CMD", "python", "-c", "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://localhost:8080/healthz', timeout=3).status == 200 else 1)"]
cases = {
    "control": {}, "wrong-path": {}, "blocked": {},
    "slow": {"env": {"STARTUP_DELAY": "120"}}, "slow-grace": {"env": {"STARTUP_DELAY": "120"}},
    "container-hc": {"hc": curl_check}, "container-hc-fixed": {"hc": py_check},
}
for name, c in cases.items():
    cont = {"name": "orders-api", "image": img, "essential": True, "command": ["python", "-c", code],
            "portMappings": [{"containerPort": 8080}],
            "environment": [{"name": k, "value": v} for k, v in c.get("env", {}).items()],
            "logConfiguration": {"logDriver": "awslogs", "options": {"awslogs-group": "/container-atlas/hc-evidence",
                                 "awslogs-region": region, "awslogs-stream-prefix": name}}}
    if "hc" in c:
        cont["healthCheck"] = {"command": c["hc"], "interval": 10, "timeout": 5, "retries": 3, "startPeriod": 10}
    json.dump({"family": f"atlas-hc-{name}", "requiresCompatibilities": ["FARGATE"], "networkMode": "awsvpc",
               "cpu": "256", "memory": "512", "runtimePlatform": {"cpuArchitecture": "X86_64", "operatingSystemFamily": "LINUX"},
               "executionRoleArn": role, "containerDefinitions": [cont],
               "tags": [{"key": "project", "value": "container-atlas"}]}, open(f"{out}/{name}.json", "w"))
PY

declare -A TG=([control]=$(out TgControl) [wrong-path]=$(out TgWrongPath) [blocked]=$(out TgBlocked) [slow]=$(out TgSlow) [slow-grace]=$(out TgSlowGrace))
declare -A SG=([blocked]=$LOCKED_SG)
declare -A GRACE=([slow-grace]=180)
start=$(date +%s)
for c in "${CASES[@]}"; do
  aws ecs register-task-definition --cli-input-json "file://$OUT/$c.json" >/dev/null
  args=(--cluster "$CLUSTER" --service-name "hc-$c" --task-definition "atlas-hc-$c" --desired-count 1 --launch-type FARGATE
        --network-configuration "awsvpcConfiguration={subnets=[$SUBNETS],securityGroups=[${SG[$c]:-$TASK_SG}],assignPublicIp=ENABLED}"
        --deployment-configuration 'deploymentCircuitBreaker={enable=true,rollback=true}'
        --tags key=project,value=container-atlas)
  [ -n "${TG[$c]:-}" ] && args+=(--load-balancers "targetGroupArn=${TG[$c]},containerName=orders-api,containerPort=8080")
  [ -n "${GRACE[$c]:-}" ] && args+=(--health-check-grace-period-seconds "${GRACE[$c]}")
  aws ecs create-service "${args[@]}" >/dev/null
  echo "created hc-$c"
done

IP=""; for _ in $(seq 1 30); do IP=$(dig +short "$ALB" @1.1.1.1 | head -1); [ -n "$IP" ] && break; sleep 10; done
echo "== watching for ${WATCH_SECONDS}s (t = seconds since services were created)"
while [ $(( $(date +%s) - start )) -lt "$WATCH_SECONDS" ]; do
  t=$(( $(date +%s) - start )); line="[t=${t}s]"
  for c in "${CASES[@]}"; do
    s=$(aws ecs describe-services --cluster "$CLUSTER" --services "hc-$c" --query 'services[0].[runningCount,deployments[0].rolloutState]' --output text | tr '\t' '/')
    line="$line $c=$s"
  done
  codes=""; for c in control wrong-path blocked slow slow-grace; do
    codes="$codes $c:$(curl -s -o /dev/null -w '%{http_code}' --max-time 4 --resolve "$ALB:80:$IP" "http://$ALB/$c/orders" || true)"
  done
  echo "$line |$codes"
  sleep 60
done

echo "== target health (reason codes)"
for c in control wrong-path blocked slow slow-grace; do
  echo "-- $c"; aws elbv2 describe-target-health --target-group-arn "${TG[$c]}" \
    --query 'TargetHealthDescriptions[].[Target.Id,TargetHealth.State,TargetHealth.Reason,TargetHealth.Description]' --output text
done
for c in "${CASES[@]}"; do
  echo "== hc-$c"
  aws ecs describe-services --cluster "$CLUSTER" --services "hc-$c" --query 'services[0].deployments[].[status,rolloutState,rolloutStateReason,failedTasks]' --output text
  aws ecs describe-services --cluster "$CLUSTER" --services "hc-$c" --query 'services[0].events[].[createdAt,message]' --output text | sort | cut -c1-330
  st=$(aws ecs list-tasks --cluster "$CLUSTER" --service-name "hc-$c" --desired-status STOPPED --query 'taskArns' --output text)
  [ -n "$st" ] && aws ecs describe-tasks --cluster "$CLUSTER" --tasks $st --query 'tasks[].[stopCode,stoppedReason,containers[0].exitCode,containers[0].healthStatus]' --output text | sort | uniq -c
  rt=$(aws ecs list-tasks --cluster "$CLUSTER" --service-name "hc-$c" --desired-status RUNNING --query 'taskArns' --output text)
  [ -n "$rt" ] && aws ecs describe-tasks --cluster "$CLUSTER" --tasks $rt --query 'tasks[].[lastStatus,healthStatus,containers[0].healthStatus]' --output text
done
echo "-- logs slow:"; aws logs filter-log-events --log-group-name /container-atlas/hc-evidence --log-stream-name-prefix slow/ --query 'events[0:6].message' --output text | tr '\t' '\n'
