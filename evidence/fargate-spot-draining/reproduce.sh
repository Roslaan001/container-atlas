#!/usr/bin/env bash
# Container Atlas Evidence: Fargate Spot Connection Draining & Keep-Alive Lifecycle Harness
#
# The local mode is a simulation. AWS mode checks deployed configuration and a controlled
# ECS stop; it cannot trigger a real Fargate Spot interruption.
#
# Modes:
#   ./reproduce.sh          Runs the local Node.js simulation harness
#   ./reproduce.sh --aws    Deploys the full CloudFormation stack alb-fargate-spot.yaml to AWS
set -euo pipefail
cd "$(dirname "$0")"

MODE="${1:-local}"

if [ "$MODE" = "--aws" ]; then
  AWS_REGION="${AWS_REGION:-eu-west-2}"
  STACK_NAME="atlas-fargate-spot-drain"
  if aws cloudformation describe-stacks --stack-name "$STACK_NAME" --region "$AWS_REGION" >/dev/null 2>&1; then
    echo "ERROR: stack $STACK_NAME already exists; refusing to modify it" >&2
    exit 1
  fi
  ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
  mask() { sed -E "s/$ACCOUNT/111122223333/g"; }

  echo "======================================================================"
  echo "[$(date -u '+%Y-%m-%d %H:%M:%SZ')] Starting AWS Fargate Spot Draining Reproduction"
  echo "Region: $AWS_REGION, Account: 111122223333"
  echo "Stack:  $STACK_NAME"
  echo "======================================================================"

  cleanup() {
    echo ""
    echo "=== Cleaning up AWS resources ==="
    if [[ -n "${SLOW_PID:-}" ]] && kill -0 "$SLOW_PID" 2>/dev/null; then
      kill "$SLOW_PID" 2>/dev/null || true
      wait "$SLOW_PID" 2>/dev/null || true
    fi
    if [[ -n "${RUN_TMP:-}" ]]; then
      rm -rf "$RUN_TMP"
    fi
    aws cloudformation delete-stack --stack-name "$STACK_NAME" --region "$AWS_REGION" || true
    echo "Stack deletion initiated. Waiting for complete removal..."
    aws cloudformation wait stack-delete-complete --stack-name "$STACK_NAME" --region "$AWS_REGION" || true
    echo "Stack $STACK_NAME deleted cleanly."
  }
  trap cleanup EXIT

  echo "Deploying CloudFormation stack..."
  aws cloudformation deploy \
    --template-file alb-fargate-spot.yaml \
    --stack-name "$STACK_NAME" \
    --region "$AWS_REGION" \
    --capabilities CAPABILITY_IAM \
    --parameter-overrides AlbDeregistrationDelay=40 ContainerStopTimeout=60

  ALB_DNS=$(aws cloudformation describe-stacks --stack-name "$STACK_NAME" --region "$AWS_REGION" \
    --query "Stacks[0].Outputs[?OutputKey=='AlbDnsName'].OutputValue" --output text)
  TG_ARN=$(aws cloudformation describe-stacks --stack-name "$STACK_NAME" --region "$AWS_REGION" \
    --query "Stacks[0].Outputs[?OutputKey=='TargetGroupArn'].OutputValue" --output text)
  echo "ALB DNS: $ALB_DNS"

  echo "Waiting for ECS service stability..."
  aws ecs wait services-stable --cluster atlas-fargate-spot-drain --services spot-drain-service --region "$AWS_REGION"
  echo "Service is stable. Reading deployed shutdown and target-drain settings..."
  STOP_TIMEOUT=$(aws ecs describe-task-definition --task-definition atlas-spot-drain-demo --region "$AWS_REGION" \
    --query 'taskDefinition.containerDefinitions[0].stopTimeout' --output text)
  DEREG_DELAY=$(aws elbv2 describe-target-group-attributes --target-group-arn "$TG_ARN" --region "$AWS_REGION" \
    --query "Attributes[?Key=='deregistration_delay.timeout_seconds'].Value | [0]" --output text)
  echo "Configured stopTimeout=${STOP_TIMEOUT}s; target deregistration delay=${DEREG_DELAY}s"
  test "$STOP_TIMEOUT" = 60 && test "$DEREG_DELAY" = 40

  echo "Probing ALB endpoint before controlled task stop..."
  curl --fail --silent --show-error -o /dev/null -w "HTTP Response Code: %{http_code}\n" "http://$ALB_DNS/healthz"

  TASKS=$(aws ecs list-tasks --cluster atlas-fargate-spot-drain --service-name spot-drain-service \
    --desired-status RUNNING --region "$AWS_REGION" --query 'taskArns' --output text)
  SPOT_TASK=$(aws ecs describe-tasks --cluster atlas-fargate-spot-drain --tasks $TASKS --region "$AWS_REGION" \
    --query "tasks[?capacityProviderName=='FARGATE_SPOT'].taskArn | [0]" --output text)
  if [ -z "$SPOT_TASK" ] || [ "$SPOT_TASK" = None ]; then
    echo "ERROR: no running FARGATE_SPOT task is available for a controlled-stop check" >&2
    exit 1
  fi
  SPOT_TASK_ID=${SPOT_TASK##*/}
  SPOT_IP=$(aws ecs describe-tasks --cluster atlas-fargate-spot-drain --tasks "$SPOT_TASK" --region "$AWS_REGION" \
    --query "tasks[0].attachments[0].details[?name=='privateIPv4Address'].value | [0]" --output text)
  RUN_TMP=$(mktemp -d)
  COOKIE="$RUN_TMP/cookies"
  HEADERS="$RUN_TMP/headers"
  PINNED=false
  echo "Finding an ALB stickiness cookie for FARGATE_SPOT task $SPOT_TASK_ID..."
  for attempt in $(seq 1 40); do
    echo "ALB stickiness selection attempt $attempt/40"
    : > "$COOKIE"
    curl --fail --silent --show-error --connect-timeout 3 --max-time 5 \
      -D "$HEADERS" -c "$COOKIE" -o /dev/null "http://$ALB_DNS/healthz"
    HEADER_TASK=$(awk 'tolower($1)=="x-ecs-task:" { gsub("\r", "", $2); print $2 }' "$HEADERS")
    if [ "$HEADER_TASK" = "$SPOT_TASK" ]; then
      PINNED=true
      break
    fi
  done
  if [ "$PINNED" != true ]; then
    echo "ERROR: could not get a sticky ALB cookie for the selected Spot task" >&2
    exit 1
  fi

  echo "Starting a 25-second request pinned to the Spot task, then stopping that task through ECS (slow-start attempt $attempt/20)..."
  START_MS=$(( $(date +%s) * 1000 ))
  curl --silent --show-error --connect-timeout 3 --max-time 50 -b "$COOKIE" \
    -o "$RUN_TMP/slow-body" -w '%{http_code}' "http://$ALB_DNS/slow" > "$RUN_TMP/slow-code" &
  SLOW_PID=$!
  SLOW_STARTED=false
  for attempt in $(seq 1 20); do
    EVENTS=$(aws logs filter-log-events --log-group-name /container-atlas/fargate-spot-draining \
      --start-time "$START_MS" --filter-pattern "\"slow-start\" \"$SPOT_TASK_ID\"" \
      --region "$AWS_REGION" --query 'events[].message' --output text 2>/dev/null || true)
    if [[ "$EVENTS" == *"slow-start"* && "$EVENTS" == *"$SPOT_TASK_ID"* ]]; then
      SLOW_STARTED=true
      break
    fi
    sleep 1
  done
  if [ "$SLOW_STARTED" != true ]; then
    echo "ERROR: the slow request did not start on the selected Spot task" >&2
    kill "$SLOW_PID" 2>/dev/null || true
    exit 1
  fi
  echo "CloudWatch confirmed the slow request started on the selected Spot task."
  aws ecs stop-task --cluster atlas-fargate-spot-drain --task "$SPOT_TASK" \
    --reason "Container Atlas controlled in-flight drain check" --region "$AWS_REGION" >/dev/null

  DRAINING=false
  for attempt in $(seq 1 15); do
    TARGET_STATE=$(aws elbv2 describe-target-health --target-group-arn "$TG_ARN" --region "$AWS_REGION" \
      --query "TargetHealthDescriptions[?Target.Id=='$SPOT_IP'].TargetHealth.State | [0]" --output text)
    echo "selected target state (attempt $attempt/15): $TARGET_STATE"
    if [ "$TARGET_STATE" = draining ]; then
      DRAINING=true
      break
    fi
    sleep 1
  done
  [ "$DRAINING" = true ] || { echo "ERROR: selected target never reported draining" >&2; exit 1; }

  if wait "$SLOW_PID"; then
    SLOW_WAIT=0
  else
    SLOW_WAIT=$?
  fi
  HTTP_CODE=$(cat "$RUN_TMP/slow-code")
  echo "In-flight request HTTP status=$HTTP_CODE; curl exit=$SLOW_WAIT"
  [ "$SLOW_WAIT" = 0 ] && [ "$HTTP_CODE" = 200 ]
  grep -q 'slow request completed' "$RUN_TMP/slow-body"

  TASK_STATUS=UNKNOWN
  for attempt in $(seq 1 45); do
    TASK_STATUS=$(aws ecs describe-tasks --cluster atlas-fargate-spot-drain --tasks "$SPOT_TASK" --region "$AWS_REGION" \
      --query 'tasks[0].lastStatus' --output text)
    echo "stopped task status (attempt $attempt/45): $TASK_STATUS"
    [ "$TASK_STATUS" = STOPPED ] && break
    sleep 1
  done
  STOP_CODE=$(aws ecs describe-tasks --cluster atlas-fargate-spot-drain --tasks "$SPOT_TASK" --region "$AWS_REGION" \
    --query 'tasks[0].stopCode' --output text)
  echo "Stopped task status=$TASK_STATUS; stopCode=$STOP_CODE (controlled ECS stop)"
  [ "$TASK_STATUS" = STOPPED ] && [ "$STOP_CODE" = UserInitiated ] || { echo "ERROR: task did not reach expected controlled-stop state" >&2; exit 1; }
  EVENTS=$(aws logs filter-log-events --log-group-name /container-atlas/fargate-spot-draining \
    --start-time "$START_MS" --filter-pattern "\"$SPOT_TASK_ID\"" \
    --region "$AWS_REGION" --query 'events[].message' --output text)
  echo "Application lifecycle logs for selected task: $EVENTS"
  [[ "$EVENTS" == *"slow-finished"* && "$EVENTS" == *"sigterm"* && "$EVENTS" == *"shutdown-complete"* ]]
  rm -rf "$RUN_TMP"

  echo "Configuration and controlled in-flight drain check complete. A real Spot interruption was not triggered. Initiating cleanup."
else
  echo "======================================================================"
  echo "[$(date -u '+%Y-%m-%d %H:%M:%SZ')] Starting Local Empirical Draining Harness"
  echo "Node version: $(node -v)"
  echo "======================================================================"

  node reproduce.js
fi
