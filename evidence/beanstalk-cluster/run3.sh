#!/usr/bin/env bash
# Third run of the Beanstalk Cluster lab (labs/beanstalk-cluster-first-environment/lab-test.sh, unchanged), with two
# additions for the incidents that came from it:
#   1. A second probe inside AWS: a Fargate task in the lab's own subnets requests the app every 2 seconds from step 6
#      to step 10, alongside the lab's probe on this machine, so a burst of errors can be placed on the client or
#      the service side (incident "Twenty-eight seconds nobody deployed").
#   2. At step 8, every application log line Beanstalk streamed to CloudWatch for the environment, including the
#      first, never-healthy v3 deployment's pods (incident "The release that never went live"). It has to be read
#      before step 10: the lab's cleanup deletes the streams.
#
# COST: the lab's own (about US$0.50 for 90 minutes, plus about US$1.00 while Beanstalk keeps the cluster for about
# three hours after the environment is terminated), plus about US$0.01 for the probe task. The probe's role, cluster
# and log group are deleted at the end.
# Needs what the lab needs (AWS CLI 2.36.47+, Podman or Docker, curl) and python3.
set -uo pipefail
cd "$(dirname "$0")"
LAB=../../labs/beanstalk-cluster-first-environment
. $LAB/common.sh
N=atlas-ebc-probe
OUT=captures-2026-11-21-run3; mkdir -p $OUT
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
mask() { sed -u "s/$ACCOUNT/111122223333/g"; }
el() { echo "[$(date -u +%T)] $*"; }

probe_cleanup() {
  PROBE=${PROBE:-$(cat /tmp/$N.task 2>/dev/null)}
  [ -n "${PROBE:-}" ] && aws ecs stop-task --cluster $N --task "$PROBE" >/dev/null 2>&1 && aws ecs wait tasks-stopped --cluster $N --tasks "$PROBE"
  aws ecs delete-cluster --cluster $N >/dev/null 2>&1
  for arn in $(aws ecs list-task-definitions --family-prefix $N --query 'taskDefinitionArns[]' --output text 2>/dev/null); do
    aws ecs deregister-task-definition --task-definition "$arn" >/dev/null; aws ecs delete-task-definitions --task-definitions "$arn" >/dev/null
  done
  aws iam detach-role-policy --role-name $N --policy-arn arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy >/dev/null 2>&1
  aws iam delete-role --role-name $N >/dev/null 2>&1
  aws logs delete-log-group --log-group-name /container-atlas/$N >/dev/null 2>&1
}

start_probe() {  # start_probe <url>
  aws iam create-role --role-name $N --tags Key=project,Value=container-atlas --assume-role-policy-document \
    '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"ecs-tasks.amazonaws.com"},"Action":"sts:AssumeRole"}]}' >/dev/null
  aws iam attach-role-policy --role-name $N --policy-arn arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy
  aws logs create-log-group --log-group-name /container-atlas/$N --tags project=container-atlas
  aws logs put-retention-policy --log-group-name /container-atlas/$N --retention-in-days 1
  aws ecs create-cluster --cluster-name $N --tags key=project,value=container-atlas >/dev/null
  local subnet vpc sg role
  subnet=$(out Subnets | cut -d, -f1)
  vpc=$(aws ec2 describe-subnets --subnet-ids "$subnet" --query 'Subnets[0].VpcId' --output text)
  sg=$(aws ec2 describe-security-groups --filters Name=vpc-id,Values="$vpc" Name=group-name,Values=default --query 'SecurityGroups[0].GroupId' --output text)
  role=$(aws iam get-role --role-name $N --query Role.Arn --output text)
  sleep 15   # let the new role propagate
  python3 -I - "$1" "$role" "$AWS_REGION" > /tmp/$N-td.json <<'PY'
import json, sys
url, role, region = sys.argv[1:]
code = """import json, signal, ssl, sys, time, urllib.request
url = sys.argv[1]; t0 = time.time(); last = None; n = bad = 0
def summary(*_):
    print(f"in-VPC probe: {n} requests, {bad} not HTTP 200", flush=True); sys.exit(0)
signal.signal(signal.SIGTERM, summary)
while True:
    try:
        with urllib.request.urlopen(url, timeout=5) as r:
            code, body = r.status, r.read(200).decode(errors="replace")
    except urllib.error.HTTPError as e: code, body = e.code, ""
    except Exception as e: code, body = type(e).__name__, ""
    n += 1; bad += code != 200
    ver = body.split('"version": "')[1].split('"')[0] if '"version": "' in body else ""
    now = f"HTTP {code} {ver}".strip()
    if now != last: print(time.strftime("%H:%M:%S", time.gmtime()), f"[{int(time.time() - t0)}s]", now, flush=True); last = now
    time.sleep(2)
"""
print(json.dumps({"family": "atlas-ebc-probe", "requiresCompatibilities": ["FARGATE"], "networkMode": "awsvpc", "cpu": "256", "memory": "512",
  "executionRoleArn": role, "tags": [{"key": "project", "value": "container-atlas"}],
  "containerDefinitions": [{"name": "probe", "image": "public.ecr.aws/docker/library/python:3.13-alpine", "essential": True, "stopTimeout": 10,
    "command": ["python", "-c", code, url],
    "logConfiguration": {"logDriver": "awslogs", "options": {"awslogs-group": "/container-atlas/atlas-ebc-probe", "awslogs-region": region, "awslogs-stream-prefix": "probe"}}}]}))
PY
  aws ecs register-task-definition --cli-input-json "file:///tmp/$N-td.json" >/dev/null
  PROBE=$(aws ecs run-task --cluster $N --launch-type FARGATE --task-definition $N \
    --network-configuration "awsvpcConfiguration={subnets=[$subnet],securityGroups=[$sg],assignPublicIp=ENABLED}" \
    --tags key=project,value=container-atlas --query 'tasks[0].taskArn' --output text)
  echo "$PROBE" > /tmp/$N.task   # the watcher runs in a subshell; the exit trap reads the task from here
  el "in-VPC probe started: ${PROBE##*/}"
}
stop_probe() {
  PROBE=${PROBE:-$(cat /tmp/$N.task 2>/dev/null)}
  [ -z "${PROBE:-}" ] && return
  aws ecs stop-task --cluster $N --task "$PROBE" >/dev/null; aws ecs wait tasks-stopped --cluster $N --tasks "$PROBE"
  el "in-VPC probe log:"
  aws logs get-log-events --log-group-name /container-atlas/$N --log-stream-name "probe/probe/${PROBE##*/}" --query 'events[].message' --output text | tr '\t' '\n'
  PROBE=; rm -f /tmp/$N.task
}
# The lab's cleanup deletes the environment's application log streams, so read them while they exist: at step 8,
# after the first v3 deployment has failed and rolled back.
save_app_logs() {
  local streams s
  streams=$(aws logs describe-log-streams --log-group-name /aws/elasticbeanstalk/application/logs \
    --query "logStreams[?contains(logStreamName,'$ENV_NAME')].logStreamName" --output text | tr '\t' ' ')
  el "saving application logs from $(echo $streams | wc -w) streams to $OUT/application-logs.txt"
  for s in $streams; do
    aws logs get-log-events --log-group-name /aws/elasticbeanstalk/application/logs --log-stream-name "$s" \
      --start-from-head --query 'events[].[timestamp,message]' --output text |
      awk -v s="${s##*.}" '{ t = strftime("%H:%M:%S", $1 / 1000, 1); $1 = ""; print t, "[" s "]" $0 }'
  done | sort > $OUT/application-logs.txt
  grep -c . $OUT/application-logs.txt | sed 's/^/lines saved: /'
}
trap 'stop_probe; probe_cleanup' EXIT

rm -f /tmp/$N.task /tmp/$N.step7
el "Beanstalk Cluster lab, run 3, $AWS_REGION, $(aws --version 2>&1 | cut -d' ' -f1)"
STEP6=; STEP7=
# Run the lab unchanged and react to its step markers.
( cd $LAB && ./lab-test.sh ) 2>&1 | mask | while IFS= read -r line; do
  echo "$line"
  case "$line" in
    *"step 6:"*) STEP6=$(date +%s); URL="https://$(aws elasticbeanstalk describe-environments --environment-names $ENV_NAME --query 'Environments[0].CNAME' --output text)/"
                 start_probe "$URL" 2>&1 | mask ;;
    *"step 7:"*) echo "STEP7_MS=$(( $(date +%s) * 1000 ))" > /tmp/$N.step7 ;;
    *"step 8:"*) save_app_logs 2>&1 | mask ;;   # before the lab's cleanup deletes the streams
    *"step 10:"*) stop_probe 2>&1 | mask ;;
  esac
done | tee $OUT/run.log

el "application logs Beanstalk streamed for $ENV_NAME, from step 7 on (first v3 deployment onwards)"
. /tmp/$N.step7 2>/dev/null || STEP7_MS=0
streams=$(aws logs describe-log-streams --log-group-name /aws/elasticbeanstalk/application/logs \
  --query "logStreams[?contains(logStreamName,'$ENV_NAME')].logStreamName" --output text | tr '\t' ' ')
echo "streams: $(echo $streams | wc -w)"
for s in $streams; do
  aws logs get-log-events --log-group-name /aws/elasticbeanstalk/application/logs --log-stream-name "$s" \
    --start-time "$STEP7_MS" --start-from-head --query 'events[].[timestamp,message]' --output text |
    awk -v s="$s" '{ $1 = strftime("%H:%M:%S", $1 / 1000, 1); print $1, "[" s "]", substr($0, index($0, $2)) }'
done | sort | mask | tee $OUT/application-logs.txt | head -80
