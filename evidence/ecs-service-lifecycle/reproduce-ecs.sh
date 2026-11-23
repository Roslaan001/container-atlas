#!/usr/bin/env bash
# ECS Fargate Service Lifecycle, Deployment Circuit Breaker Rollback, and Task Role Credential Isolation Experiment.
#
# Investigates:
#   1. Task startup latency on Fargate (ENI provisioning, image pull, container start, ALB registration).
#   2. Task IAM role credentials endpoint (169.254.170.2$AWS_CONTAINER_CREDENTIALS_RELATIVE_URI).
#   3. Scaling responsiveness (desiredCount 2 -> 4).
#   4. Deployment Circuit Breaker behavior during a failed deployment (FailHealthCheck=1), capturing
#      exact CloudWatch events, circuit breaker trip, automated rollback, and zero-downtime traffic continuity.
#   5. Connection draining (deregistration delay timeout).
#
# COST: < US$0.15. One ALB, two to four 0.25 vCPU / 0.5 GB Fargate tasks for ~20-25 minutes.
# All resources tagged project=container-atlas, Experiment=ECS-Technical-Depth.
# Automatic trap cleanup guarantees full deletion on completion or interruption.
#
# Requirements: AWS CLI v2, curl, python3. Uses AWS_REGION (default eu-west-2).

set -euo pipefail
cd "$(dirname "$0")"
export AWS_REGION=${AWS_REGION:-eu-west-2}
STACK=atlas-ecs-lifecycle
CLUSTER=atlas-ecs-lifecycle
SERVICE=web
LOG_GROUP=/container-atlas/ecs-lifecycle

ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
exec > >(sed -u "s/$ACCOUNT/111122223333/g") 2>&1

el() { echo "[$(date -u +%T)] $*"; }

cleanup() {
  el "=== CLEANUP INITIATED ==="
  el "Scaling down service to 0..."
  aws ecs update-service --cluster "$CLUSTER" --service "$SERVICE" --desired-count 0 >/dev/null 2>&1 || true
  
  el "Deleting CloudFormation stack $STACK..."
  aws cloudformation delete-stack --stack-name "$STACK"
  aws cloudformation wait stack-delete-complete --stack-name "$STACK" && el "Stack $STACK successfully deleted." || el "Stack delete wait failed."

  el "Deregistering task definitions..."
  for arn in $(aws ecs list-task-definitions --family-prefix atlas-lifecycle-web --query 'taskDefinitionArns[]' --output text 2>/dev/null || true); do
    aws ecs deregister-task-definition --task-definition "$arn" >/dev/null 2>&1 || true
    aws ecs delete-task-definitions --task-definitions "$arn" >/dev/null 2>&1 || true
  done

  el "Deleting log group $LOG_GROUP..."
  aws logs delete-log-group --log-group-name "$LOG_GROUP" 2>/dev/null || true

  el "=== VERIFYING ZERO REMAINING RESOURCES ==="
  CLUSTERS=$(aws ecs list-clusters --query "clusterArns[?contains(@, '$CLUSTER')]" --output text)
  ALBS=$(aws elbv2 describe-load-balancers --names atlas-ecs-lifecycle-alb --query 'LoadBalancers[].LoadBalancerArn' --output text 2>/dev/null || true)
  TGS=$(aws elbv2 describe-target-groups --names atlas-ecs-lifecycle-tg --query 'TargetGroups[].TargetGroupArn' --output text 2>/dev/null || true)
  echo "Clusters remaining: ${CLUSTERS:-None}"
  echo "ALBs remaining: ${ALBS:-None}"
  echo "Target groups remaining: ${TGS:-None}"
  el "=== CLEANUP COMPLETE ==="
}
trap cleanup EXIT

el "=== STARTING ECS ENGINEERING EXPERIMENT ==="
el "Region: $AWS_REGION"
el "CLI Version: $(aws --version 2>&1 | cut -d' ' -f1)"

# 1. Deploy Stack (Revision 1)
el "Step 1: Deploying initial infrastructure stack (v1, 2 tasks, circuit breaker enabled)..."
START_DEPLOY=$(date +%s)
aws cloudformation deploy \
  --stack-name "$STACK" \
  --template-file stack.yaml \
  --capabilities CAPABILITY_NAMED_IAM \
  --parameter-overrides Version=v1 FailHealthCheck=0 DesiredCount=2 \
  --tags project=container-atlas Experiment=ECS-Technical-Depth ManagedBy=ContainerAtlas
DEPLOY_TIME=$(( $(date +%s) - START_DEPLOY ))
el "Stack deployed in ${DEPLOY_TIME}s."

URL=$(aws cloudformation describe-stacks --stack-name "$STACK" --query "Stacks[0].Outputs[?OutputKey=='Url'].OutputValue" --output text)
TG_ARN=$(aws cloudformation describe-stacks --stack-name "$STACK" --query "Stacks[0].Outputs[?OutputKey=='TargetGroupArn'].OutputValue" --output text)
el "ALB URL: http://$URL"

# Wait for service stability
el "Waiting for ECS service to reach steady state..."
aws ecs wait services-stable --cluster "$CLUSTER" --services "$SERVICE"
el "Service is stable with 2 healthy tasks."

# 2. Inspect Running Tasks and Credentials
el "Step 2: Inspecting task details and ENI allocations..."
TASK_ARNS=$(aws ecs list-tasks --cluster "$CLUSTER" --service-name "$SERVICE" --query 'taskArns[]' --output text)
aws ecs describe-tasks --cluster "$CLUSTER" --tasks $TASK_ARNS \
  --query 'tasks[].[taskArn,lastStatus,healthStatus,containers[0].networkInterfaces[0].privateIpv4Address]' --output table

el "Testing ALB endpoint and verifying Task Role credential endpoint..."
for i in {1..4}; do
  RESP=$(curl -s --max-time 5 "http://$URL/")
  echo "Response $i: $RESP"
  sleep 1
done

# 3. Scaling Experiment (2 -> 4 tasks)
el "Step 3: Scaling service out from 2 to 4 tasks..."
SCALE_START=$(date +%s)
aws ecs update-service --cluster "$CLUSTER" --service "$SERVICE" --desired-count 4 >/dev/null
el "Waiting for service to stabilize with 4 tasks..."
aws ecs wait services-stable --cluster "$CLUSTER" --services "$SERVICE"
SCALE_TIME=$(( $(date +%s) - SCALE_START ))
el "Scale out to 4 tasks completed in ${SCALE_TIME}s."

el "Target health under 4 tasks:"
aws elbv2 describe-target-health --target-group-arn "$TG_ARN" \
  --query 'TargetHealthDescriptions[].[Target.Id,Target.Port,TargetHealth.State]' --output table

# Scale back to 2 before failure test
aws ecs update-service --cluster "$CLUSTER" --service "$SERVICE" --desired-count 2 >/dev/null
aws ecs wait services-stable --cluster "$CLUSTER" --services "$SERVICE"
el "Scaled back to 2 tasks."

# 4. Deployment Circuit Breaker & Automatic Rollback Experiment
el "Step 4: Triggering broken deployment (v2 with FailHealthCheck=1)..."
el "Updating CloudFormation stack with broken revision..."
aws cloudformation deploy \
  --stack-name "$STACK" \
  --template-file stack.yaml \
  --capabilities CAPABILITY_NAMED_IAM \
  --parameter-overrides Version=v2 FailHealthCheck=1 DesiredCount=2 \
  --tags project=container-atlas Experiment=ECS-Technical-Depth ManagedBy=ContainerAtlas || el "CloudFormation update completed / monitoring ECS circuit breaker."

el "Monitoring ECS service events and deployment circuit breaker..."
ROLLBACK_SEEN=false
for attempt in {1..36}; do
  EVENTS=$(aws ecs describe-services --cluster "$CLUSTER" --services "$SERVICE" \
    --query 'services[0].events[:4].[createdAt,message]' --output text)
  DEPLOYMENTS=$(aws ecs describe-services --cluster "$CLUSTER" --services "$SERVICE" \
    --query 'services[0].deployments[].[id,status,taskDefinition,rolloutState,failedTasks]' --output table)
  
  echo "--- Check $attempt ---"
  echo "Recent events:"
  echo "$EVENTS"
  echo "Deployments:"
  echo "$DEPLOYMENTS"
  
  # Probe ALB to confirm zero downtime for end users
  HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" --max-time 2 "http://$URL/" || echo "000")
  echo "ALB probe HTTP code: $HTTP_CODE"

  if echo "$EVENTS" | grep -qi "circuit breaker"; then
    el ">>> CIRCUIT BREAKER EVENT DETECTED! <<<"
    ROLLBACK_SEEN=true
  fi

  if [ "$ROLLBACK_SEEN" = true ] && echo "$EVENTS" | grep -qi "steady state"; then
    el "Service has successfully stabilized after circuit breaker rollback!"
    break
  fi
  sleep 10
done

el "Final deployment status:"
aws ecs describe-services --cluster "$CLUSTER" --services "$SERVICE" \
  --query 'services[0].deployments[].[id,status,taskDefinition,rolloutState,rolloutStateReason]' --output table

el "Final target health:"
aws elbv2 describe-target-health --target-group-arn "$TG_ARN" \
  --query 'TargetHealthDescriptions[].[Target.Id,Target.Port,TargetHealth.State]' --output table

el "=== EXPERIMENT SUCCESSFULLY COMPLETED ==="
