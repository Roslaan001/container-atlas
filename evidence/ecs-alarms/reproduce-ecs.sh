#!/usr/bin/env bash
# Measures what alarms and Container Insights show for an ECS service behind a load balancer when a bad
# release is deployed (1) with the deployment circuit breaker and (2) with nothing protecting users.
#
# COST: about US$0.10. A load balancer, two to four 0.25 vCPU Fargate tasks for about 45 minutes,
# three CloudWatch alarms and Container Insights metrics (charged per metric, prorated), and public IPv4
# addresses. Everything is deleted at the end, including on failure.
#
# Needs: AWS CLI v2, python3, curl. Uses AWS_REGION (default eu-west-2).
set -euo pipefail
cd "$(dirname "$0")"
export AWS_REGION=${AWS_REGION:-eu-west-2}
STACK=atlas-ecs-alarms; CLUSTER=atlas-alarms; SERVICE=web
OUT=${OUT:-$(mktemp -d)}; mkdir -p "$OUT"
el() { echo "[$(date -u +%T)] $*"; }
cleanup() {
  echo "== cleanup"
  aws ecs update-service --cluster $CLUSTER --service $SERVICE --desired-count 0 >/dev/null 2>&1 || true
  aws cloudformation delete-stack --stack-name $STACK
  aws cloudformation wait stack-delete-complete --stack-name $STACK && echo "stack $STACK deleted"
  for arn in $(aws ecs list-task-definitions --family-prefix atlas-alarms-web --status ACTIVE --query 'taskDefinitionArns[]' --output text) \
             $(aws ecs list-task-definitions --family-prefix atlas-alarms-probe --status ACTIVE --query 'taskDefinitionArns[]' --output text); do
    aws ecs deregister-task-definition --task-definition "$arn" >/dev/null
    aws ecs delete-task-definitions --task-definitions "$arn" >/dev/null || true
  done
  aws logs delete-log-group --log-group-name "/aws/ecs/containerinsights/$CLUSTER/performance" 2>/dev/null && echo "deleted the Container Insights log group" || true
  echo "Results kept in $OUT"
}
trap cleanup EXIT

el "deploying $STACK (v1, two tasks)"
aws cloudformation deploy --stack-name $STACK --template-file stack.yaml --capabilities CAPABILITY_IAM --tags project=container-atlas >/dev/null
URL=$(aws cloudformation describe-stacks --stack-name $STACK --query "Stacks[0].Outputs[?OutputKey=='Url'].OutputValue" --output text)
GOOD=$(aws ecs describe-services --cluster $CLUSTER --services $SERVICE --query 'services[0].taskDefinition' --output text)
el "service stable at $URL"

bad_revision() {  # registers a copy of the good revision that listens on the wrong port
  aws ecs describe-task-definition --task-definition "$GOOD" --query taskDefinition --output json | python3 -I -c '
import json, sys
t = json.load(sys.stdin)
for k in ["taskDefinitionArn","revision","status","requiresAttributes","compatibilities","registeredAt","registeredBy"]: t.pop(k, None)
for e in t["containerDefinitions"][0]["environment"]:
    if e["name"] == "WRONG_PORT": e["value"] = "1"
    if e["name"] == "APP_VERSION": e["value"] = "v3"
print(json.dumps(t))' > "$OUT/bad.json"
  aws ecs register-task-definition --cli-input-json "file://$OUT/bad.json" --query taskDefinition.taskDefinitionArn --output text
}
alarms() { aws cloudwatch describe-alarms --alarm-name-prefix atlas-alarms- --query 'MetricAlarms[].[AlarmName,StateValue]' --output text; }
deployments() { aws ecs describe-services --cluster $CLUSTER --services $SERVICE \
  --query 'services[0].deployments[].[status,rolloutState,taskDefinition,desiredCount,runningCount,failedTasks]' --output text | sed -E 's#arn:aws:ecs:[^/]+/##'; }

el "baseline: 2 minutes of requests"; ./probe.sh "$URL" 120; alarms

el "release 1: bad revision, circuit breaker on, minimumHealthyPercent 100"
BAD=$(bad_revision)
aws ecs update-service --cluster $CLUSTER --service $SERVICE --task-definition "$BAD" \
  --deployment-configuration 'minimumHealthyPercent=100,maximumPercent=200,deploymentCircuitBreaker={enable=true,rollback=true}' >/dev/null
./probe.sh "$URL" 900 > "$OUT/probe-1.txt" & P=$!
# A second probe inside AWS, in the same VPC, so client-side network trouble on this machine can be told apart
# from errors the service returned. It runs as a Fargate task and logs to CloudWatch.
out() { aws cloudformation describe-stacks --stack-name $STACK --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text; }
INPROBE=$(python3 -I - "$URL" "$(out ExecutionRoleArn)" "$AWS_REGION" > "$OUT/probe-td.json" <<'PY'
import json, sys
url, role, region = sys.argv[1:]
code = """import json, signal, sys, time, urllib.request
url = sys.argv[1]; t0 = time.time(); last = None; n = bad = 0
def summary(*_):
    print(f"in-VPC probe: {n} requests, {bad} not HTTP 200", flush=True); sys.exit(0)
signal.signal(signal.SIGTERM, summary)
while True:
    try:
        with urllib.request.urlopen(url, timeout=5) as r:
            code, ver = r.status, json.loads(r.read()).get('version', '')
    except urllib.error.HTTPError as e: code, ver = e.code, ''
    except Exception as e: code, ver = type(e).__name__, ''
    n += 1; bad += code != 200
    now = f"HTTP {code} {ver}".strip()
    if now != last: print(f"[{int(time.time() - t0)}s] {now}", flush=True); last = now
    time.sleep(2)
"""
print(json.dumps({"family": "atlas-alarms-probe", "requiresCompatibilities": ["FARGATE"], "networkMode": "awsvpc", "cpu": "256", "memory": "512",
  "executionRoleArn": role, "tags": [{"key": "project", "value": "container-atlas"}],
  "containerDefinitions": [{"name": "probe", "image": "public.ecr.aws/docker/library/python:3.13-alpine", "essential": True, "stopTimeout": 10,
    "command": ["python", "-c", code, url],
    "logConfiguration": {"logDriver": "awslogs", "options": {"awslogs-group": "/container-atlas/ecs-alarms", "awslogs-region": region, "awslogs-stream-prefix": "probe"}}}]}))
PY
aws ecs register-task-definition --cli-input-json "file://$OUT/probe-td.json" >/dev/null
aws ecs run-task --cluster $CLUSTER --launch-type FARGATE --task-definition atlas-alarms-probe \
  --network-configuration "awsvpcConfiguration={subnets=[$(out SubnetA)],securityGroups=[$(out TaskSg)],assignPublicIp=ENABLED}" \
  --tags key=project,value=container-atlas --query 'tasks[0].taskArn' --output text)
for i in $(seq 90); do
  d=$(deployments); s=$(echo "$d" | awk '$1=="PRIMARY"{print $2}')
  echo "$d" | sed "s/^/[$(date -u +%T)]   /" | sort -u >> "$OUT/deployments-1.txt"
  if echo "$d" | grep -q "PRIMARY.*COMPLETED" && ! echo "$d" | grep -q ACTIVE; then break; fi
  sleep 10
done
sleep 60; kill $P 2>/dev/null || true; wait $P 2>/dev/null || true
aws ecs stop-task --cluster $CLUSTER --task "$INPROBE" >/dev/null; aws ecs wait tasks-stopped --cluster $CLUSTER --tasks "$INPROBE"
uniq "$OUT/deployments-1.txt" | tail -15; echo "-- probe from this machine"; cat "$OUT/probe-1.txt"
echo "-- probe inside AWS (same VPC)"
aws logs get-log-events --log-group-name /container-atlas/ecs-alarms --log-stream-name "probe/probe/${INPROBE##*/}" --query 'events[].message' --output text | tr '\t' '\n'
alarms
aws ecs describe-services --cluster $CLUSTER --services $SERVICE --query 'services[0].events[0:8].[createdAt,message]' --output text | cut -c1-200 | sed -E "s/$(aws sts get-caller-identity --query Account --output text)/111122223333/g"

el "release 2: the same bad revision, circuit breaker off, minimumHealthyPercent 0"
# maximumPercent 100 forces ECS to stop the old tasks before starting new ones. Services with Availability Zone
# rebalancing (on by default for new services) reject that, so turn rebalancing off for this deployment.
aws ecs update-service --cluster $CLUSTER --service $SERVICE --task-definition "$BAD" --availability-zone-rebalancing DISABLED \
  --deployment-configuration 'minimumHealthyPercent=0,maximumPercent=100,deploymentCircuitBreaker={enable=false,rollback=false}' >/dev/null
el "deployed"
./probe.sh "$URL" 420 > "$OUT/probe-2.txt" || true
cat "$OUT/probe-2.txt"; alarms
el "restoring the good revision"
aws ecs update-service --cluster $CLUSTER --service $SERVICE --task-definition "$GOOD" \
  --deployment-configuration 'minimumHealthyPercent=100,maximumPercent=200,deploymentCircuitBreaker={enable=true,rollback=true}' >/dev/null
aws ecs wait services-stable --cluster $CLUSTER --services $SERVICE
el "stable again"; ./probe.sh "$URL" 60; sleep 120; alarms

el "alarm history (state changes)"
for a in atlas-alarms-elb-5xx atlas-alarms-unhealthy-targets atlas-alarms-no-healthy-targets; do
  aws cloudwatch describe-alarm-history --alarm-name $a --history-item-type StateUpdate \
    --query 'AlarmHistoryItems[].[Timestamp,AlarmName,HistorySummary]' --output text
done | sort

el "Container Insights: metrics it published for the service"
aws cloudwatch list-metrics --namespace ECS/ContainerInsights --dimensions Name=ClusterName,Value=$CLUSTER Name=ServiceName,Value=$SERVICE \
  --query 'Metrics[].MetricName' --output text | tr '\t' '\n' | sort -u | tr '\n' ' '; echo
echo "-- per-task memory (MiB), maximum per 5 minutes:"
for t in $(aws cloudwatch list-metrics --namespace ECS/ContainerInsights --metric-name MemoryUtilized \
           --query "Metrics[?length(Dimensions)==\`3\` && Dimensions[?Name=='TaskId']].Dimensions[?Name=='TaskId'].Value" --output text | tr '\t' '\n' | sort -u | head -4); do
  v=$(aws cloudwatch get-metric-statistics --namespace ECS/ContainerInsights --metric-name MemoryUtilized \
      --dimensions Name=ClusterName,Value=$CLUSTER Name=TaskDefinitionFamily,Value=atlas-alarms-web Name=TaskId,Value=$t \
      --start-time "$(date -u -d '-90 min' +%FT%TZ)" --end-time "$(date -u +%FT%TZ)" --period 300 --statistics Maximum \
      --query 'max(Datapoints[].Maximum)' --output text 2>/dev/null)
  echo "   task ${t:0:8}…  MemoryUtilized max: $v"
done
