#!/usr/bin/env bash
# Safe to rerun. Deletes the ECS service before disassociating and deleting its capacity provider.
set -uo pipefail
export AWS_REGION=${AWS_REGION:-eu-west-2}
STACK=atlas-lab-ecs-ec2
CLUSTER=atlas-lab-ecs-ec2
SERVICE=atlas-lab-ec2-workers
TASK_FAMILY=atlas-lab-ecs-ec2-worker

service_status() {
  aws ecs describe-services --cluster "$CLUSTER" --services "$SERVICE" \
    --query 'services[0].status' --output text 2>/dev/null || echo NONE
}

if [ "$(service_status)" = ACTIVE ]; then
  echo "== deleting ECS service $SERVICE and waiting for its tasks to stop"
  aws ecs delete-service --cluster "$CLUSTER" --service "$SERVICE" --force >/dev/null
  aws ecs wait services-inactive --cluster "$CLUSTER" --services "$SERVICE"
fi

if aws ecs describe-clusters --clusters "$CLUSTER" \
    --query "clusters[?status=='ACTIVE'].clusterName" --output text 2>/dev/null | grep -q "$CLUSTER"; then
  echo "== removing the lab capacity provider from the cluster"
  aws ecs put-cluster-capacity-providers --cluster "$CLUSTER" \
    --capacity-providers FARGATE FARGATE_SPOT \
    --default-capacity-provider-strategy capacityProvider=FARGATE,weight=1 >/dev/null
fi

echo "== deregistering task definitions from this lab"
for arn in $(aws ecs list-task-definitions --family-prefix "$TASK_FAMILY" --status ACTIVE \
    --query 'taskDefinitionArns[]' --output text 2>/dev/null | tr '\t' '\n' | grep -v '^None$' || true); do
  [ -z "$arn" ] || aws ecs deregister-task-definition --task-definition "$arn" >/dev/null
done

if aws cloudformation describe-stacks --stack-name "$STACK" >/dev/null 2>&1; then
  echo "== deleting stack $STACK (instances, Auto Scaling group, provider, cluster and role)"
  aws cloudformation delete-stack --stack-name "$STACK"
  if aws cloudformation wait stack-delete-complete --stack-name "$STACK"; then
    echo "   stack deleted"
  else
    echo "   stack deletion failed; inspect the first DELETE_FAILED event, then rerun this script" >&2
    exit 1
  fi
else
  echo "== stack $STACK is already absent"
fi
echo "Now run ./verify-cleanup.sh"
