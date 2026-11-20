#!/usr/bin/env bash
# Read-only check that nothing billable or active from the lab is left. Exits 1 if anything remains.
set -uo pipefail
export AWS_REGION=${AWS_REGION:-eu-west-2}
left=0
check() { if [ -n "$2" ] && [ "$2" != "None" ]; then echo "LEFT: $1: $2"; left=1; else echo "ok:   $1"; fi; }
check "CloudFormation stack" "$(aws cloudformation describe-stacks --stack-name atlas-lab-batch --query 'Stacks[0].StackStatus' --output text 2>/dev/null)"
check "job queue" "$(aws batch describe-job-queues --job-queues atlas-lab-queue --query 'jobQueues[].jobQueueName' --output text)"
check "compute environment" "$(aws batch describe-compute-environments --compute-environments atlas-lab-fargate --query 'computeEnvironments[].computeEnvironmentName' --output text)"
check "active job definitions" "$(aws batch describe-job-definitions --status ACTIVE --query "jobDefinitions[?starts_with(jobDefinitionName,'atlas-lab-')].jobDefinitionArn" --output text)"
check "log group" "$(aws logs describe-log-groups --log-group-name-prefix /container-atlas/batch-lab --query 'logGroups[].logGroupName' --output text)"
check "lab VPC" "$(aws ec2 describe-vpcs --filters Name=tag:lab,Values=batch-first-job --query 'Vpcs[].VpcId' --output text)"
if [ "$left" = 0 ]; then echo "Everything from the lab is gone."; else echo "Some resources remain. Run ./cleanup.sh again." >&2; fi
exit "$left"
