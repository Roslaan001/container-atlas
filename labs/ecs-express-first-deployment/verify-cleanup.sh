#!/usr/bin/env bash
# Read-only check that nothing from the lab is left. Exits 1 if anything remains.
set -uo pipefail
export AWS_REGION=${AWS_REGION:-eu-west-2}
left=0
check() {  # check <label> <output>
  if [ -n "$2" ] && [ "$2" != "None" ]; then echo "LEFT: $1: $2"; left=1; else echo "ok:   $1"; fi
}
check "CloudFormation stack" "$(aws cloudformation describe-stacks --stack-name atlas-lab-express --query 'Stacks[0].StackStatus' --output text 2>/dev/null)"
check "ECS cluster" "$(aws ecs describe-clusters --clusters atlas-lab-express --query "clusters[?status=='ACTIVE'].clusterName" --output text)"
check "Express load balancers" "$(aws elbv2 describe-load-balancers --query "LoadBalancers[?starts_with(LoadBalancerName,'ecs-express-gateway')].LoadBalancerName" --output text)"
check "lab VPC" "$(aws ec2 describe-vpcs --filters Name=tag:lab,Values=ecs-express-first-deployment --query 'Vpcs[].VpcId' --output text)"
check "log groups" "$(aws logs describe-log-groups --log-group-name-prefix /aws/ecs/atlas-lab-express --query 'logGroups[].logGroupName' --output text)"
check "task definitions" "$(aws ecs list-task-definitions --status ACTIVE --query 'taskDefinitionArns[]' --output text | tr '\t' '\n' | grep '/atlas-lab-express-' || true)"
if [ "$left" = 0 ]; then echo "Everything from the lab is gone."; else echo "Some resources remain. Run ./cleanup.sh again, or see the lab's manual cleanup section." >&2; fi
exit "$left"
