#!/usr/bin/env bash
# Reproduces the evidence for the "can't reach the database" incident on Fargate.
#
# COST: a few US cents. One long-running 0.25 vCPU task (the fake database) for about 5 minutes
# and two short client tasks. VPC with an internet gateway only. Deleted when the script exits.
#
# Needs: AWS CLI v2, python3, credentials allowed to manage CloudFormation, ECS, EC2 (VPC),
# CloudWatch Logs and IAM roles. AWS_REGION defaults to eu-west-2.
set -euo pipefail
cd "$(dirname "$0")"
export AWS_REGION=${AWS_REGION:-eu-west-2}
STACK=atlas-net-evidence
CLUSTER=atlas-net-evidence
OUT=$(mktemp -d)
FAMILIES=(atlas-net-db atlas-net-client)

cleanup() {
  set +e; echo "== cleanup"
  for t in $(aws ecs list-tasks --cluster "$CLUSTER" --query 'taskArns' --output text 2>/dev/null); do aws ecs stop-task --cluster "$CLUSTER" --task "$t" >/dev/null; done
  sleep 5
  aws ecs wait tasks-stopped --cluster "$CLUSTER" --tasks $(aws ecs list-tasks --cluster "$CLUSTER" --desired-status STOPPED --query 'taskArns' --output text) 2>/dev/null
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
SUBNET=$(out SubnetId); APP_SG=$(out AppSg); OTHER_SG=$(out OtherSg); DB_SG=$(out DbSg); ROLE=$(out ExecutionRoleArn)

td() {  # td <family> <python file>
  local code; code=$(python3 -I -c 'import json,sys; print(json.dumps(open(sys.argv[1]).read()))' "$2")
  cat > "$OUT/$1.json" <<JSON
{"family":"$1","requiresCompatibilities":["FARGATE"],"networkMode":"awsvpc","cpu":"256","memory":"512",
 "runtimePlatform":{"cpuArchitecture":"X86_64","operatingSystemFamily":"LINUX"},"executionRoleArn":"$ROLE",
 "tags":[{"key":"project","value":"container-atlas"}],
 "containerDefinitions":[{"name":"main","image":"public.ecr.aws/docker/library/python:3.13-alpine","essential":true,
   "command":["python","-c",$code],
   "logConfiguration":{"logDriver":"awslogs","options":{"awslogs-group":"/container-atlas/net-evidence","awslogs-region":"$AWS_REGION","awslogs-stream-prefix":"$1"}}}]}
JSON
  aws ecs register-task-definition --cli-input-json "file://$OUT/$1.json" >/dev/null
}
td atlas-net-db app/fake_db.py
td atlas-net-client app/client.py
run() {  # run <family> <security group> [overrides json]
  aws ecs run-task --cluster "$CLUSTER" --launch-type FARGATE --task-definition "$1" \
    --network-configuration "awsvpcConfiguration={subnets=[$SUBNET],securityGroups=[$2],assignPublicIp=ENABLED}" \
    ${3:+--overrides "$3"} --tags key=project,value=container-atlas --query 'tasks[0].taskArn' --output text
}

DB=$(run atlas-net-db "$DB_SG")
aws ecs wait tasks-running --cluster "$CLUSTER" --tasks "$DB"
DB_IP=$(aws ecs describe-tasks --cluster "$CLUSTER" --tasks "$DB" --query "tasks[0].attachments[0].details[?name=='privateIPv4Address'].value" --output text)
echo "fake-db at $DB_IP"
TARGETS="$DB_IP:5432,$DB_IP:5433,db.orders.internal:5432,api.ecr.$AWS_REGION.amazonaws.com:443"
ov() { echo "{\"containerOverrides\":[{\"name\":\"main\",\"environment\":[{\"name\":\"TARGETS\",\"value\":\"$1\"}]}]}"; }
C1=$(run atlas-net-client "$APP_SG" "$(ov "$TARGETS")")
C2=$(run atlas-net-client "$OTHER_SG" "$(ov "$DB_IP:5432")")
aws ecs wait tasks-stopped --cluster "$CLUSTER" --tasks "$C1" "$C2"
show() {  # show <task arn> <description>
  echo "-- client $2"
  aws logs get-log-events --log-group-name /container-atlas/net-evidence --log-stream-name "atlas-net-client/main/${1##*/}" \
    --query 'events[].message' --output text | tr '\t' '\n'
}
show "$C1" "from the app's security group"
show "$C2" "from a security group the database doesn't allow"
echo "-- fake-db log"
aws logs get-log-events --log-group-name /container-atlas/net-evidence --log-stream-name "atlas-net-db/main/${DB##*/}" --query 'events[].message' --output text | tr '\t' '\n'
