#!/usr/bin/env bash
# Maintainer run: builds a small ECS-on-EC2 cluster, forces capacity-provider scale-out,
# checks task placement, then runs cleanup and its read-only verification.
set -euo pipefail
cd "$(dirname "$0")"
export AWS_REGION=${AWS_REGION:-eu-west-2}
: "${VPC_ID:?Set VPC_ID to the VPC containing SUBNET_ID}"
: "${SUBNET_ID:?Set SUBNET_ID to a public subnet with outbound internet access}"
trap './cleanup.sh; ./verify-cleanup.sh' EXIT
t0=$(date +%s)
el() { echo "[$(( $(date +%s) - t0 ))s] $*"; }
out() {
  aws cloudformation describe-stacks --stack-name atlas-lab-ecs-ec2 \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text
}

el "deploying the one-AZ ECS-on-EC2 stack"
aws cloudformation deploy --stack-name atlas-lab-ecs-ec2 --template-file stack.yaml \
  --parameter-overrides ExistingVpcId="$VPC_ID" ExistingSubnetId="$SUBNET_ID" --capabilities CAPABILITY_IAM \
  --tags project=container-atlas lab=ecs-ec2-capacity-provider >/dev/null
CLUSTER=$(out ClusterName)
CAPACITY_PROVIDER=$(out CapacityProviderName)
ASG=$(out AutoScalingGroupName)
el "associating the managed capacity provider"
aws ecs put-cluster-capacity-providers --cluster "$CLUSTER" \
  --capacity-providers "$CAPACITY_PROVIDER" \
  --default-capacity-provider-strategy "capacityProvider=$CAPACITY_PROVIDER,weight=1" >/dev/null

el "waiting for the initial EC2 host to register with ECS"
for _ in $(seq 1 36); do
  CONTAINER_INSTANCE=$(aws ecs list-container-instances --cluster "$CLUSTER" --status ACTIVE \
    --query 'containerInstanceArns[0]' --output text)
  [ "$CONTAINER_INSTANCE" != None ] && break
  sleep 10
done
if [ "$CONTAINER_INSTANCE" = None ]; then
  INSTANCE_ID=$(aws autoscaling describe-auto-scaling-groups --auto-scaling-group-names "$ASG" \
    --query 'AutoScalingGroups[0].Instances[0].InstanceId' --output text)
  echo "No ECS container instance registered after six minutes. EC2 console output for $INSTANCE_ID:" >&2
  aws ec2 get-console-output --instance-id "$INSTANCE_ID" --latest --query Output --output text >&2 || true
  exit 1
fi

el "registering a small, non-networked worker task"
TASK_DEFINITION=$(aws ecs register-task-definition --family atlas-lab-ecs-ec2-worker \
  --network-mode bridge --requires-compatibilities EC2 --cpu 256 --memory 256 \
  --container-definitions '[{"name":"worker","image":"public.ecr.aws/docker/library/busybox:1.36.1","essential":true,"cpu":128,"memory":128,"command":["sh","-c","sleep 3600"]}]' \
  --tags key=project,value=container-atlas key=lab,value=ecs-ec2-capacity-provider \
  --query 'taskDefinition.taskDefinitionArn' --output text)

el "starting one task on the initial instance"
aws ecs create-service --cluster "$CLUSTER" --service-name atlas-lab-ec2-workers \
  --task-definition "$TASK_DEFINITION" --desired-count 1 \
  --capacity-provider-strategy "capacityProvider=$CAPACITY_PROVIDER,weight=1" \
  --placement-constraints type=distinctInstance \
  --tags key=project,value=container-atlas key=lab,value=ecs-ec2-capacity-provider >/dev/null
aws ecs wait services-stable --cluster "$CLUSTER" --services atlas-lab-ec2-workers
el "one task is running; asking for a second task on a different instance"
aws ecs update-service --cluster "$CLUSTER" --service atlas-lab-ec2-workers \
  --desired-count 2 >/dev/null
aws ecs wait services-stable --cluster "$CLUSTER" --services atlas-lab-ec2-workers

RUNNING=$(aws ecs describe-services --cluster "$CLUSTER" --services atlas-lab-ec2-workers \
  --query 'services[0].runningCount' --output text)
TASKS=$(aws ecs list-tasks --cluster "$CLUSTER" --service-name atlas-lab-ec2-workers \
  --desired-status RUNNING --query 'taskArns' --output text)
CONTAINER_INSTANCES=$(aws ecs describe-tasks --cluster "$CLUSTER" --tasks $TASKS \
  --query 'tasks[].containerInstanceArn' --output text | tr '\t' '\n' | sort -u | wc -l | tr -d ' ')
el "service runningCount=$RUNNING; distinct ECS container instances=$CONTAINER_INSTANCES"
[ "$RUNNING" = 2 ] && [ "$CONTAINER_INSTANCES" = 2 ]
aws ecs describe-tasks --cluster "$CLUSTER" --tasks $TASKS \
  --query 'tasks[].{task:taskArn,containerInstance:containerInstanceArn,lastStatus:lastStatus}' --output table
el "scale-out and distinct placement confirmed; cleanup runs on exit"
