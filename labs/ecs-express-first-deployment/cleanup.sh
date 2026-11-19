#!/usr/bin/env bash
# Cleanup for the "ECS Express Mode: first deployment" lab. Safe to run more than once.
#
# Order matters. The Express service owns a load balancer whose network interfaces sit in the
# lab VPC. Deleting the CloudFormation stack before the service is fully gone fails, because
# the VPC still has dependencies. In testing, the service took about 8 minutes to delete.
set -uo pipefail
export AWS_REGION=${AWS_REGION:-eu-west-2}
STACK=atlas-lab-express
CLUSTER=atlas-lab-express
SERVICE=hello-express

svc_status() { aws ecs describe-services --cluster "$CLUSTER" --services "$SERVICE" --query 'services[0].status' --output text 2>/dev/null || echo NONE; }

if [ "$(svc_status)" = "ACTIVE" ]; then
  echo "== deleting Express service $SERVICE"
  ARN=$(aws ecs describe-services --cluster "$CLUSTER" --services "$SERVICE" --query 'services[0].serviceArn' --output text)
  aws ecs delete-express-gateway-service --service-arn "$ARN" >/dev/null
fi
echo "== waiting for the service and its load balancer to be removed (about 8 minutes)"
for _ in $(seq 1 60); do
  s=$(svc_status)
  case "$s" in INACTIVE|NONE|None|MISSING) break ;; esac
  echo "   service status: $s"; sleep 20
done

echo "== deleting what Express Mode leaves behind: its log group and task definitions"
for lg in $(aws logs describe-log-groups --log-group-name-prefix "/aws/ecs/${CLUSTER}/${SERVICE}" --query 'logGroups[].logGroupName' --output text); do
  aws logs delete-log-group --log-group-name "$lg" && echo "   deleted log group $lg"
done
for arn in $(aws ecs list-task-definitions --status ACTIVE --query 'taskDefinitionArns[]' --output text | tr '\t' '\n' | grep "/${CLUSTER}-${SERVICE}:"); do
  aws ecs deregister-task-definition --task-definition "$arn" >/dev/null
  aws ecs delete-task-definitions --task-definitions "$arn" >/dev/null && echo "   deleted $arn"
done

echo "== deleting stack $STACK"
aws cloudformation delete-stack --stack-name "$STACK"
if aws cloudformation wait stack-delete-complete --stack-name "$STACK"; then
  echo "   stack deleted"
else
  echo "   stack deletion failed. Open the stack's Events tab in the CloudFormation console:" >&2
  echo "   the first DELETE_FAILED event names the resource that blocked it. Then run this script again." >&2
  exit 1
fi
echo "Now run ./verify-cleanup.sh"
