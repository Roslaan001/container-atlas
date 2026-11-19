#!/usr/bin/env bash
# Cleanup for the "Lambda container image: first function" lab. Safe to run more than once.
set -uo pipefail
export AWS_REGION=${AWS_REGION:-eu-west-2}
FN=atlas-orders-fn
if aws lambda get-function --function-name "$FN" >/dev/null 2>&1; then
  aws lambda delete-function --function-name "$FN" && echo "deleted function $FN"
fi
# Lambda creates this log group on first invocation. It is not part of the stack.
aws logs delete-log-group --log-group-name "/aws/lambda/$FN" 2>/dev/null && echo "deleted log group /aws/lambda/$FN"
echo "== deleting stack atlas-lab-lambda (the ECR repository is emptied on delete)"
aws cloudformation delete-stack --stack-name atlas-lab-lambda
if aws cloudformation wait stack-delete-complete --stack-name atlas-lab-lambda; then
  echo "   stack deleted"
else
  echo "   stack deletion failed: open the stack's Events tab in the CloudFormation console" >&2; exit 1
fi
echo "Now run ./verify-cleanup.sh"
