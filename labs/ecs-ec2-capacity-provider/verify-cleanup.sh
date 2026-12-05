#!/usr/bin/env bash
# Read-only check that no tagged lab resource or active task definition remains.
# AWS CLI errors are verification failures, never evidence that a resource is absent.
set -uo pipefail
export AWS_REGION=${AWS_REGION:-eu-west-2}
left=0

check_query() {
  local label=$1
  shift
  local output
  if output=$("$@" 2>&1); then
    if [ -n "$output" ] && [ "$output" != None ]; then
      echo "LEFT: $label: $output"
      left=1
    else
      echo "ok:   $label is absent"
    fi
  else
    echo "ERROR: could not verify $label: $output" >&2
    left=1
  fi
}

check_capacity_provider() {
  local result
  if result=$(aws ecs describe-capacity-providers --capacity-providers atlas-lab-ecs-ec2 \
      --query "join(',', [capacityProviders[0].status, capacityProviders[0].updateStatus, failures[0].reason][])" --output text 2>&1); then
    case "$result" in
      MISSING)
        echo "ok:   ECS capacity provider is absent (ECS returned the expected MISSING failure)"
        ;;
      INACTIVE,DELETE_COMPLETE)
        echo "ok:   ECS capacity provider is deleted (ECS retained an INACTIVE tombstone)"
        ;;
      *"The specified capacity provider does not exist."*)
        echo "ok:   ECS capacity provider is absent (ECS returned its not-found response)"
        ;;
      None|'')
        echo "ERROR: ECS returned neither a capacity provider nor an explicit MISSING result" >&2
        left=1
        ;;
      *)
        echo "LEFT: ECS capacity provider exists or ECS returned an unexpected failure: $result"
        left=1
        ;;
    esac
  else
    case "$result" in
      *"The specified capacity provider does not exist."*)
        echo "ok:   ECS capacity provider is absent (ECS returned its not-found error)"
        ;;
      *)
        echo "ERROR: could not verify ECS capacity provider: $result" >&2
        left=1
        ;;
    esac
  fi
}

check_query "CloudFormation stack" aws cloudformation list-stacks \
  --query "StackSummaries[?StackName=='atlas-lab-ecs-ec2' && StackStatus!='DELETE_COMPLETE'].StackStatus" \
  --output text

check_query "ECS cluster" aws ecs list-clusters \
  --query "clusterArns[?contains(@, ':cluster/atlas-lab-ecs-ec2')]" --output text

check_capacity_provider

check_query "Auto Scaling group" aws autoscaling describe-auto-scaling-groups \
  --query "AutoScalingGroups[?AutoScalingGroupName=='atlas-lab-ecs-ec2'].AutoScalingGroupName" \
  --output text

check_query "tagged EC2 instances" aws ec2 describe-instances \
  --filters Name=tag:lab,Values=ecs-ec2-capacity-provider \
    Name=instance-state-name,Values=pending,running,stopping,stopped,shutting-down \
  --query 'Reservations[].Instances[].InstanceId' --output text

check_query "active task definitions" aws ecs list-task-definitions \
  --family-prefix atlas-lab-ecs-ec2-worker --status ACTIVE \
  --query 'taskDefinitionArns[]' --output text

if [ "$left" = 0 ]; then
  echo "Everything from the lab is gone."
else
  echo "Verification was incomplete or some resources remain. Resolve each ERROR, then rerun this script." >&2
fi
exit "$left"
