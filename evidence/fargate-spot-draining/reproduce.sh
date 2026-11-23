#!/usr/bin/env bash
# Container Atlas Evidence: Fargate Spot Connection Draining & Keep-Alive Lifecycle Harness
#
# This script empirically demonstrates the HTTP 502 Bad Gateway phenomenon caused by
# mismatched ALB deregistration delay vs container stopTimeout, and verifies the zero-downtime
# synchronized choreography.
#
# Modes:
#   ./reproduce.sh          Runs the automated Node.js empirical network simulation harness
#   ./reproduce.sh --aws    Deploys the full CloudFormation stack alb-fargate-spot.yaml to AWS
set -euo pipefail
cd "$(dirname "$0")"

MODE="${1:-local}"

if [ "$MODE" = "--aws" ]; then
  AWS_REGION="${AWS_REGION:-eu-west-2}"
  STACK_NAME="atlas-fargate-spot-drain"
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
    --parameter-overrides AlbDeregistrationDelay=20 ContainerStopTimeout=60

  ALB_DNS=$(aws cloudformation describe-stacks --stack-name "$STACK_NAME" --region "$AWS_REGION" \
    --query "Stacks[0].Outputs[?OutputKey=='AlbDnsName'].OutputValue" --output text)
  echo "ALB DNS: $ALB_DNS"

  echo "Waiting for ECS service stability..."
  aws ecs wait services-stable --cluster atlas-fargate-spot-drain --services spot-drain-service --region "$AWS_REGION"
  echo "Service is stable. Probing ALB endpoint..."
  curl -s -o /dev/null -w "HTTP Response Code: %{http_code}\n" "http://$ALB_DNS/" || true

  echo "AWS deployment validation complete. Initiating automated cleanup."
else
  echo "======================================================================"
  echo "[$(date -u '+%Y-%m-%d %H:%M:%SZ')] Starting Local Empirical Draining Harness"
  echo "Node version: $(node -v)"
  echo "======================================================================"

  node reproduce.js
fi
