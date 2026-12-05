#!/usr/bin/env bash
# Runs both short Fargate tasks and removes the stack, including on failure.
set -euo pipefail
cd "$(dirname "$0")"
export AWS_REGION=${AWS_REGION:-eu-west-2}
STACK_NAME=${STACK_NAME:-atlas-lab-fargate}
CLUSTER_NAME=${CLUSTER_NAME:-atlas-lab-fargate}
LOG_GROUP=${LOG_GROUP:-/container-atlas/fargate-lab}
ACTIVE_TASK_ARN=

cleanup_on_exit() {
  if [[ -n "$ACTIVE_TASK_ARN" ]]; then
    aws ecs stop-task --cluster "$CLUSTER_NAME" --task "$ACTIVE_TASK_ARN" \
      --reason "Container Atlas Fargate lab cleanup" >/dev/null 2>&1 || true
    aws ecs wait tasks-stopped --cluster "$CLUSTER_NAME" --tasks "$ACTIVE_TASK_ARN" || true
  fi
  ./cleanup.sh || echo "cleanup failed; run ./cleanup.sh manually" >&2
}
trap cleanup_on_exit EXIT

aws cloudformation deploy --stack-name "$STACK_NAME" --template-file stack.yaml \
  --capabilities CAPABILITY_IAM --tags project=container-atlas lab=fargate-task-sizing

SUBNET_ID=$(aws cloudformation describe-stacks --stack-name "$STACK_NAME" \
  --query 'Stacks[0].Outputs[?OutputKey==`SubnetId`].OutputValue | [0]' --output text)
SECURITY_GROUP=$(aws cloudformation describe-stacks --stack-name "$STACK_NAME" \
  --query 'Stacks[0].Outputs[?OutputKey==`SecurityGroupId`].OutputValue | [0]' --output text)

for size in small large; do
  TASK_SHAPE=$(aws ecs describe-task-definition --task-definition "atlas-lab-fargate-$size" \
    --query 'taskDefinition.[cpu,memory]' --output text)
  printf 'Task definition CPU and memory (CPU units, MiB): %s\n' "$TASK_SHAPE"
  case "$size:$TASK_SHAPE" in
    small:$'256\t512'|large:$'512\t1024') ;;
    *) echo "ERROR: unexpected CPU/memory shape for $size task: $TASK_SHAPE" >&2; exit 1 ;;
  esac
  TASK_ARN=$(aws ecs run-task --cluster "$CLUSTER_NAME" --launch-type FARGATE \
    --task-definition "atlas-lab-fargate-$size" \
    --network-configuration "awsvpcConfiguration={subnets=[$SUBNET_ID],securityGroups=[$SECURITY_GROUP],assignPublicIp=ENABLED}" \
    --query 'tasks[0].taskArn' --output text)
  if [[ -z "$TASK_ARN" || "$TASK_ARN" == "None" ]]; then
    echo "ERROR: ECS did not return a task ARN for $size task" >&2
    exit 1
  fi
  ACTIVE_TASK_ARN=$TASK_ARN
  aws ecs wait tasks-stopped --cluster "$CLUSTER_NAME" --tasks "$TASK_ARN"
  TASK_RESULT=$(aws ecs describe-tasks --cluster "$CLUSTER_NAME" --tasks "$TASK_ARN" \
    --query 'tasks[0].[lastStatus,stopCode,containers[0].exitCode,containers[0].networkInterfaces[0].privateIpv4Address]' \
    --output text)
  printf 'Task status, stop code, exit code, private IP: %s\n' "$TASK_RESULT"
  read -r TASK_STATUS STOP_CODE EXIT_CODE PRIVATE_IP <<< "$TASK_RESULT"
  if [[ "$TASK_STATUS" != "STOPPED" || "$EXIT_CODE" != "0" ]]; then
    echo "ERROR: $size task did not stop successfully (status=$TASK_STATUS stopCode=$STOP_CODE exitCode=$EXIT_CODE)" >&2
    exit 1
  fi
  if [[ -z "$PRIVATE_IP" || "$PRIVATE_IP" == "None" ]]; then
    echo "ERROR: $size task did not report a private IPv4 address" >&2
    exit 1
  fi
  aws logs get-log-events --log-group-name "$LOG_GROUP" \
    --log-stream-name "fargate/$size/$(basename "$TASK_ARN")" \
    --query 'events[].message' --output text || true
  ACTIVE_TASK_ARN=
done

./cleanup.sh
trap - EXIT
./verify-cleanup.sh
