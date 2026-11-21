#!/usr/bin/env bash
# Runs an ECS service on a mix of Fargate and Fargate Spot, then stops one Spot task the way a Spot
# interruption does (SIGTERM, then up to stopTimeout before SIGKILL) and measures the graceful shutdown and
# the replacement. AWS offers no way to trigger a real Fargate Spot interruption, so `ecs stop-task`
# stands in for it; the signal sequence the container sees is the same.
#
# COST: about US$0.01. Four 0.25 vCPU / 0.5 GB tasks (one on-demand, three Spot) with public IPv4 addresses for
# about 10 minutes, in a VPC created and deleted by this script, including on failure.
# Needs: AWS CLI v2. Uses AWS_REGION (default eu-west-2).
set -euo pipefail
cd "$(dirname "$0")"
export AWS_REGION=${AWS_REGION:-eu-west-2}
STACK=atlas-fargate-spot; CLUSTER=atlas-fargate-spot; LOGS=/container-atlas/fargate-spot
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
mask() { sed -E "s/$ACCOUNT/111122223333/g"; }
el() { echo "[$(date -u +%T)] $*"; }
cleanup() {
  echo "== cleanup"
  aws ecs update-service --cluster $CLUSTER --service spot-demo --desired-count 0 >/dev/null 2>&1 || true
  aws ecs delete-service --cluster $CLUSTER --service spot-demo --force >/dev/null 2>&1 || true
  for t in $(aws ecs list-tasks --cluster $CLUSTER --query taskArns --output text 2>/dev/null); do aws ecs stop-task --cluster $CLUSTER --task "$t" >/dev/null 2>&1 || true; done
  aws ecs wait services-inactive --cluster $CLUSTER --services spot-demo 2>/dev/null || true
  for r in $(aws ecs list-task-definitions --family-prefix atlas-spot-demo --query taskDefinitionArns --output text 2>/dev/null); do aws ecs deregister-task-definition --task-definition "$r" >/dev/null; done
  aws cloudformation delete-stack --stack-name $STACK
  aws cloudformation wait stack-delete-complete --stack-name $STACK && echo "deleted stack $STACK"
}
trap cleanup EXIT

el "$AWS_REGION, $(aws --version 2>&1 | cut -d' ' -f1)"
aws cloudformation deploy --stack-name $STACK --template-file stack.yaml --capabilities CAPABILITY_IAM >/dev/null
out() { aws cloudformation describe-stacks --stack-name $STACK --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text; }
SUBNETS=$(out Subnets); SG=$(out SecurityGroup); ROLE=$(out ExecutionRole)

# The container logs when it starts, when SIGTERM arrives, and when it has finished its in-flight work.
SCRIPT='echo "$(date -u +%T) started"; trap "echo \"\$(date -u +%T) SIGTERM received, finishing in-flight work\"; sleep 10; echo \"\$(date -u +%T) finished, exiting 0\"; exit 0" TERM; while true; do sleep 1; done'
cat > taskdef.json <<JSON
{"family":"atlas-spot-demo","networkMode":"awsvpc","requiresCompatibilities":["FARGATE"],"cpu":"256","memory":"512",
 "executionRoleArn":"$ROLE",
 "containerDefinitions":[{"name":"app","image":"public.ecr.aws/docker/library/busybox:stable","essential":true,"stopTimeout":120,
   "entryPoint":["sh","-c"],"command":[$(printf '%s' "$SCRIPT" | python3 -c 'import json,sys; print(json.dumps(sys.stdin.read()))')],
   "logConfiguration":{"logDriver":"awslogs","options":{"awslogs-group":"$LOGS","awslogs-region":"$AWS_REGION","awslogs-stream-prefix":"spot"}}}]}
JSON
aws ecs register-task-definition --cli-input-json file://taskdef.json --query taskDefinition.revision --output text >/dev/null

el "== Service: 4 tasks, strategy FARGATE base=1 weight=1, FARGATE_SPOT weight=3"
aws ecs create-service --cluster $CLUSTER --service-name spot-demo --task-definition atlas-spot-demo --desired-count 4 \
  --capacity-provider-strategy capacityProvider=FARGATE,base=1,weight=1 capacityProvider=FARGATE_SPOT,weight=3 \
  --network-configuration "awsvpcConfiguration={subnets=[$SUBNETS],securityGroups=[$SG],assignPublicIp=ENABLED}" >/dev/null
aws ecs wait services-stable --cluster $CLUSTER --services spot-demo
el "stable"
tasks() { aws ecs describe-tasks --cluster $CLUSTER --tasks $(aws ecs list-tasks --cluster $CLUSTER --service-name spot-demo --desired-status RUNNING --query taskArns --output text) \
  --query 'tasks[].[taskArn, capacityProviderName, lastStatus]' --output text; }
tasks | awk '{n=split($1,a,"/"); print a[n], $2, $3}' | tee before.txt
echo "on-demand: $(grep -c ' FARGATE ' before.txt), Spot: $(grep -c FARGATE_SPOT before.txt)"

VICTIM=$(aws ecs list-tasks --cluster $CLUSTER --service-name spot-demo --desired-status RUNNING --query taskArns --output text | tr '\t' '\n' | while read -r t; do
  [ "$(aws ecs describe-tasks --cluster $CLUSTER --tasks "$t" --query 'tasks[0].capacityProviderName' --output text)" = FARGATE_SPOT ] && echo "$t" && break; done)
VID=${VICTIM##*/}
el "== Stopping Spot task $VID (stands in for an interruption)"
aws ecs stop-task --cluster $CLUSTER --task "$VICTIM" --reason "Simulated Spot interruption" >/dev/null
aws ecs wait tasks-stopped --cluster $CLUSTER --tasks "$VICTIM"
el "task stopped"
aws ecs describe-tasks --cluster $CLUSTER --tasks "$VICTIM" \
  --query 'tasks[0].{stoppedReason:stoppedReason, stopCode:stopCode, exitCode:containers[0].exitCode, stoppingAt:stoppingAt, stoppedAt:stoppedAt}' --output json
sleep 10
el "== The task's own log"
aws logs get-log-events --log-group-name $LOGS --log-stream-name "spot/app/$VID" --query 'events[].message' --output text | tr '\t' '\n'

el "== Waiting for the service to replace it"
aws ecs wait services-stable --cluster $CLUSTER --services spot-demo
el "stable again"
tasks | awk '{n=split($1,a,"/"); print a[n], $2, $3}' | tee after.txt
echo "on-demand: $(grep -c ' FARGATE ' after.txt), Spot: $(grep -c FARGATE_SPOT after.txt)"
aws ecs describe-services --cluster $CLUSTER --services spot-demo --query 'services[0].events[0:4].[createdAt,message]' --output text | mask
rm -f before.txt after.txt taskdef.json
