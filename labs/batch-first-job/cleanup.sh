#!/usr/bin/env bash
# Cleanup for the "AWS Batch: first job" lab. Safe to run more than once.
set -uo pipefail
export AWS_REGION=${AWS_REGION:-eu-west-2}
QUEUE=atlas-lab-queue
if aws batch describe-job-queues --job-queues "$QUEUE" --query 'jobQueues[0].jobQueueName' --output text 2>/dev/null | grep -q "$QUEUE"; then
  echo "== stopping any jobs that haven't finished"
  for st in SUBMITTED PENDING RUNNABLE STARTING RUNNING; do
    for j in $(aws batch list-jobs --job-queue "$QUEUE" --job-status "$st" --query 'jobSummaryList[].jobId' --output text); do
      aws batch terminate-job --job-id "$j" --reason "Container Atlas lab cleanup" && echo "   terminated $j ($st)"
    done
  done
fi
echo "== deleting stack atlas-lab-batch (queue, compute environment, job definitions, VPC, log group)"
aws cloudformation delete-stack --stack-name atlas-lab-batch
if aws cloudformation wait stack-delete-complete --stack-name atlas-lab-batch; then
  echo "   stack deleted"
else
  echo "   stack deletion failed: open the stack's Events tab in the CloudFormation console" >&2; exit 1
fi
echo "Now run ./verify-cleanup.sh"
