#!/usr/bin/env bash
# Read-only check that nothing from the lab is left. Exits 1 if anything remains.
set -uo pipefail
export AWS_REGION=${AWS_REGION:-eu-west-2}
left=0
check() { if [ -n "$2" ] && [ "$2" != "None" ]; then echo "LEFT: $1: $2"; left=1; else echo "ok:   $1"; fi; }
check "Lambda function" "$(aws lambda get-function --function-name atlas-orders-fn --query 'Configuration.FunctionName' --output text 2>/dev/null)"
check "log group" "$(aws logs describe-log-groups --log-group-name-prefix /aws/lambda/atlas-orders-fn --query 'logGroups[].logGroupName' --output text)"
check "ECR repository" "$(aws ecr describe-repositories --repository-names atlas-lab/orders-fn --query 'repositories[].repositoryName' --output text 2>/dev/null)"
check "CloudFormation stack" "$(aws cloudformation describe-stacks --stack-name atlas-lab-lambda --query 'Stacks[0].StackStatus' --output text 2>/dev/null)"
if [ "$left" = 0 ]; then echo "Everything from the lab is gone."; else echo "Some resources remain. Run ./cleanup.sh again." >&2; fi
exit "$left"
