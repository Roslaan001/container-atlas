#!/usr/bin/env bash
set -euo pipefail

REGION="eu-west-2"
PROJECT="ContainerAtlas"
EXPERIMENT="AWSBatchEngineering"
TIMESTAMP=$(date -u +"%Y-%m-%d %H:%M:%SZ")

ROLE_NAME="atlas-batch-execution-role"
CE_NAME="atlas-batch-fargate-ce"
JQ_NAME="atlas-batch-jq"
JOB_DEF_NAME="atlas-batch-job-def"

SUBNET_1="subnet-00beab8e043a6c970"
SUBNET_2="subnet-00801bdff924e59c8"
SEC_GROUP="sg-0112c6a4317a66555"

ACCOUNT_ID=$(aws sts get-caller-identity --query "Account" --output text)

echo "[$TIMESTAMP] === STARTING AWS BATCH EXPERIMENT ==="
echo "[$TIMESTAMP] Region: $REGION"
echo "[$TIMESTAMP] Account: $ACCOUNT_ID"

cleanup() {
  echo "[$(date -u +"%H:%M:%SZ")] === CLEANUP INITIATED ==="
  
  # Disable and delete job queue
  if aws batch describe-job-queues --job-queues "$JQ_NAME" --region "$REGION" --query "jobQueues[0].jobQueueName" --output text 2>/dev/null | grep -q "$JQ_NAME"; then
    echo "Disabling job queue $JQ_NAME..."
    aws batch update-job-queue --job-queue "$JQ_NAME" --state DISABLED --region "$REGION" >/dev/null || true
    sleep 5
    echo "Deleting job queue $JQ_NAME..."
    aws batch delete-job-queue --job-queue "$JQ_NAME" --region "$REGION" >/dev/null || true
    
    for i in {1..40}; do
      STATUS=$(aws batch describe-job-queues --job-queues "$JQ_NAME" --region "$REGION" --query "jobQueues[0].status" --output text 2>/dev/null || echo "DELETED")
      if [ "$STATUS" = "DELETED" ] || [ -z "$STATUS" ] || [ "$STATUS" = "None" ]; then
        echo "Job queue deleted."
        break
      fi
      sleep 3
    done
  fi

  # Disable and delete compute environment
  if aws batch describe-compute-environments --compute-environments "$CE_NAME" --region "$REGION" --query "computeEnvironments[0].computeEnvironmentName" --output text 2>/dev/null | grep -q "$CE_NAME"; then
    echo "Disabling compute environment $CE_NAME..."
    aws batch update-compute-environment --compute-environment "$CE_NAME" --state DISABLED --region "$REGION" >/dev/null || true
    sleep 5
    echo "Deleting compute environment $CE_NAME..."
    aws batch delete-compute-environment --compute-environment "$CE_NAME" --region "$REGION" >/dev/null || true
    
    for i in {1..40}; do
      STATUS=$(aws batch describe-compute-environments --compute-environments "$CE_NAME" --region "$REGION" --query "computeEnvironments[0].status" --output text 2>/dev/null || echo "DELETED")
      if [ "$STATUS" = "DELETED" ] || [ -z "$STATUS" ] || [ "$STATUS" = "None" ]; then
        echo "Compute environment deleted."
        break
      fi
      sleep 4
    done
  fi

  # Deregister job definitions
  ARNS=$(aws batch describe-job-definitions --job-definition-name "$JOB_DEF_NAME" --status ACTIVE --region "$REGION" --query "jobDefinitions[*].jobDefinitionArn" --output text 2>/dev/null || true)
  for arn in $ARNS; do
    echo "Deregistering job definition: $arn"
    aws batch deregister-job-definition --job-definition "$arn" --region "$REGION" >/dev/null || true
  done

  # Delete IAM role
  if aws iam get-role --role-name "$ROLE_NAME" >/dev/null 2>&1; then
    echo "Deleting IAM role $ROLE_NAME..."
    aws iam detach-role-policy --role-name "$ROLE_NAME" --policy-arn "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy" || true
    aws iam delete-role --role-name "$ROLE_NAME" || true
  fi

  echo "[$(date -u +"%H:%M:%SZ")] === CLEANUP COMPLETE ==="
}

trap cleanup EXIT

echo "Step 1: Creating Task Execution IAM Role..."
cat << 'EOF' > /tmp/batch-trust-policy.json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Service": "ecs-tasks.amazonaws.com"
      },
      "Action": "sts:AssumeRole"
    }
  ]
}
EOF

if ! aws iam get-role --role-name "$ROLE_NAME" >/dev/null 2>&1; then
  aws iam create-role \
    --role-name "$ROLE_NAME" \
    --assume-role-policy-document file:///tmp/batch-trust-policy.json \
    --tags "Key=Project,Value=$PROJECT" "Key=ManagedBy,Value=$PROJECT" >/dev/null

  aws iam attach-role-policy \
    --role-name "$ROLE_NAME" \
    --policy-arn "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
fi

EXEC_ROLE_ARN="arn:aws:iam::$ACCOUNT_ID:role/$ROLE_NAME"
echo "Execution Role: $EXEC_ROLE_ARN"
sleep 5

echo "Step 2: Creating Fargate Compute Environment..."
aws batch create-compute-environment \
  --compute-environment-name "$CE_NAME" \
  --type MANAGED \
  --state ENABLED \
  --compute-resources "{
    \"type\": \"FARGATE\",
    \"maxvCpus\": 16,
    \"subnets\": [\"$SUBNET_1\", \"$SUBNET_2\"],
    \"securityGroupIds\": [\"$SEC_GROUP\"]
  }" \
  --tags "Project=$PROJECT,ManagedBy=$PROJECT,Experiment=$EXPERIMENT" \
  --region "$REGION" >/dev/null

echo "Waiting for Compute Environment to become VALID..."
for i in {1..30}; do
  STATUS=$(aws batch describe-compute-environments --compute-environments "$CE_NAME" --region "$REGION" --query "computeEnvironments[0].status" --output text)
  if [ "$STATUS" = "VALID" ]; then
    echo "Compute environment is VALID."
    break
  fi
  sleep 4
done

echo "Step 3: Creating Job Queue..."
aws batch create-job-queue \
  --job-queue-name "$JQ_NAME" \
  --state ENABLED \
  --priority 1 \
  --compute-environment-order "[{\"order\": 1, \"computeEnvironment\": \"$CE_NAME\"}]" \
  --tags "Project=$PROJECT,ManagedBy=$PROJECT,Experiment=$EXPERIMENT" \
  --region "$REGION" >/dev/null

echo "Waiting for Job Queue to become VALID..."
for i in {1..30}; do
  STATUS=$(aws batch describe-job-queues --job-queues "$JQ_NAME" --region "$REGION" --query "jobQueues[0].status" --output text)
  if [ "$STATUS" = "VALID" ]; then
    echo "Job Queue is VALID."
    break
  fi
  sleep 3
done

echo "Step 4: Registering Job Definition via JSON template..."
cat << EOF > /tmp/batch-container-props.json
{
  "image": "public.ecr.aws/docker/library/alpine:latest",
  "command": ["sh", "-c", "echo === ATLAS BATCH EXECUTION START ===; echo Worker array index: \$AWS_BATCH_JOB_ARRAY_INDEX; echo Worker hostname: \$(hostname); date -u; sleep 3; echo === ATLAS BATCH EXECUTION END ==="],
  "executionRoleArn": "${EXEC_ROLE_ARN}",
  "resourceRequirements": [
    {"type": "VCPU", "value": "0.25"},
    {"type": "MEMORY", "value": "512"}
  ],
  "networkConfiguration": {
    "assignPublicIp": "ENABLED"
  }
}
EOF

aws batch register-job-definition \
  --job-definition-name "$JOB_DEF_NAME" \
  --type container \
  --platform-capabilities FARGATE \
  --container-properties file:///tmp/batch-container-props.json \
  --tags "Project=$PROJECT,ManagedBy=$PROJECT,Experiment=$EXPERIMENT" \
  --region "$REGION" >/dev/null

echo "Job Definition registered."

echo "Step 5: EXPERIMENT A — Single Job Lifecycle..."
JOB_A_ID=$(aws batch submit-job \
  --job-name "atlas-single-job" \
  --job-queue "$JQ_NAME" \
  --job-definition "$JOB_DEF_NAME" \
  --region "$REGION" \
  --query "jobId" --output text)

echo "Job A submitted: $JOB_A_ID"

PREV_STATUS=""
START_TIME=$(date +%s)
while true; do
  STATUS=$(aws batch describe-jobs --jobs "$JOB_A_ID" --region "$REGION" --query "jobs[0].status" --output text)
  if [ "$STATUS" != "$PREV_STATUS" ]; then
    CURR_TIME=$(date +%s)
    ELAPSED=$((CURR_TIME - START_TIME))
    echo "[+${ELAPSED}s] Job A status: $STATUS"
    PREV_STATUS="$STATUS"
  fi
  if [ "$STATUS" = "SUCCEEDED" ] || [ "$STATUS" = "FAILED" ]; then
    break
  fi
  sleep 2
done

echo "Job A Details:"
aws batch describe-jobs --jobs "$JOB_A_ID" --region "$REGION" --query "jobs[0].{JobId:jobId,Status:status,StatusReason:statusReason,CreatedAt:createdAt,StartedAt:startedAt,StoppedAt:stoppedAt,LogStream:container.logStreamName}" --output json

echo "Step 6: EXPERIMENT B — Array Job (3 Children)..."
ARRAY_JOB_ID=$(aws batch submit-job \
  --job-name "atlas-array-sweep" \
  --job-queue "$JQ_NAME" \
  --job-definition "$JOB_DEF_NAME" \
  --array-properties size=3 \
  --region "$REGION" \
  --query "jobId" --output text)

echo "Array Job submitted: $ARRAY_JOB_ID (3 child tasks)"

START_TIME=$(date +%s)
while true; do
  STATUS=$(aws batch describe-jobs --jobs "$ARRAY_JOB_ID" --region "$REGION" --query "jobs[0].status" --output text)
  SUMMARY=$(aws batch describe-jobs --jobs "$ARRAY_JOB_ID" --region "$REGION" --query "jobs[0].arrayProperties.statusSummary" --output json)
  CURR_TIME=$(date +%s)
  ELAPSED=$((CURR_TIME - START_TIME))
  echo "[+${ELAPSED}s] Array Job Status: $STATUS | Child Summary: $SUMMARY"
  if [ "$STATUS" = "SUCCEEDED" ] || [ "$STATUS" = "FAILED" ]; then
    break
  fi
  sleep 4
done

echo "Child Jobs list output:"
aws batch list-jobs --array-job-id "$ARRAY_JOB_ID" --region "$REGION" --output table

echo "Verifying distinct AWS_BATCH_JOB_ARRAY_INDEX outputs from CloudWatch logs:"
for idx in 0 1 2; do
  LOG_STREAM=$(aws batch describe-jobs --jobs "${ARRAY_JOB_ID}:${idx}" --region "$REGION" --query "jobs[0].container.logStreamName" --output text)
  echo "--- Child $idx (LogStream: $LOG_STREAM) ---"
  aws logs get-log-events --log-group-name "/aws/batch/job" --log-stream-name "$LOG_STREAM" --region "$REGION" --query "events[*].message" --output text || true
done

echo "Step 7: EXPERIMENT C — Controlled Failure Reproduction (Non-Zero Exit Code)..."
FAIL_JOB_ID=$(aws batch submit-job \
  --job-name "atlas-failed-job" \
  --job-queue "$JQ_NAME" \
  --job-definition "$JOB_DEF_NAME" \
  --container-overrides '{"command": ["sh", "-c", "echo \"[FATAL ERROR] Data corrupt, terminating with code 1\" && exit 1"]}' \
  --region "$REGION" \
  --query "jobId" --output text)

echo "Failure Job submitted: $FAIL_JOB_ID"

START_TIME=$(date +%s)
while true; do
  STATUS=$(aws batch describe-jobs --jobs "$FAIL_JOB_ID" --region "$REGION" --query "jobs[0].status" --output text)
  if [ "$STATUS" = "FAILED" ] || [ "$STATUS" = "SUCCEEDED" ]; then
    CURR_TIME=$(date +%s)
    ELAPSED=$((CURR_TIME - START_TIME))
    echo "[+${ELAPSED}s] Failure Job reached: $STATUS"
    break
  fi
  sleep 2
done

echo "Failure Job Details and Reason Code:"
aws batch describe-jobs --jobs "$FAIL_JOB_ID" --region "$REGION" --query "jobs[0].{JobId:jobId,Status:status,StatusReason:statusReason,ExitCode:container.exitCode,LogStream:container.logStreamName}" --output json

echo "=== ALL BATCH EXPERIMENTS COMPLETED SUCCESSFULLY ==="
