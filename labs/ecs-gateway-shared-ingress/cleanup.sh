#!/usr/bin/env bash
# Cleanup for the "Amazon ECS Gateway: Shared Ingress" lab. Safe to run more than once.
set -euo pipefail

STACK_NAME="atlas-lab-gateway"
GATEWAY_NAME="atlas-lab-gw"
CLUSTER_NAME="atlas-lab-gateway"
export AWS_REGION="${AWS_REGION:-eu-west-2}"

echo "== Disassociating clusters and deleting ECS Gateway: ${GATEWAY_NAME}"
if aws ecs describe-gateway --gateway "${GATEWAY_NAME}" >/dev/null 2>&1; then
  # Disassociate cluster if associated
  aws ecs disassociate-gateway-from-cluster \
    --gateway "${GATEWAY_NAME}" \
    --cluster "${CLUSTER_NAME}" >/dev/null 2>&1 || true

  # Disable deletion protection and delete gateway
  aws ecs update-gateway --gateway "${GATEWAY_NAME}" --no-deletion-protection >/dev/null 2>&1 || true
  aws ecs delete-gateway --gateway "${GATEWAY_NAME}" >/dev/null 2>&1 || true
  echo "ok: gateway ${GATEWAY_NAME} deleted"
fi

echo "== Deleting any active services in cluster ${CLUSTER_NAME}"
for svc in $(aws ecs list-services --cluster "${CLUSTER_NAME}" --query 'serviceArns[]' --output text 2>/dev/null || true); do
  if [ -n "$svc" ]; then
    echo "Deleting service: $svc"
    aws ecs update-service --cluster "${CLUSTER_NAME}" --service "$svc" --desired-count 0 >/dev/null 2>&1 || true
    aws ecs delete-service --cluster "${CLUSTER_NAME}" --service "$svc" --force >/dev/null 2>&1 || true
  fi
done

echo "== Deleting CloudFormation stack: ${STACK_NAME}"
aws cloudformation delete-stack --stack-name "${STACK_NAME}"
echo "Waiting for stack deletion to complete..."
aws cloudformation wait stack-delete-complete --stack-name "${STACK_NAME}" 2>/dev/null || true

echo "== Deleting task definitions created during lab"
for td in $(aws ecs list-task-definitions --status ACTIVE --query 'taskDefinitionArns[]' --output text 2>/dev/null | tr '\t' '\n' | grep '/atlas-lab-gateway-' || true); do
  if [ -n "$td" ]; then
    aws ecs deregister-task-definition --task-definition "$td" >/dev/null
    aws ecs delete-task-definitions --task-definitions "$td" >/dev/null 2>&1 || true
  fi
done

echo "== Deleting CloudWatch log groups"
for lg in $(aws logs describe-log-groups --log-group-name-prefix "/aws/ecs/atlas-lab-gateway" --query 'logGroups[].logGroupName' --output text 2>/dev/null || true); do
  if [ -n "$lg" ]; then
    aws logs delete-log-group --log-group-name "$lg" >/dev/null
  fi
done

echo "Cleanup finished. Run ./verify-cleanup.sh to prove nothing remains."
