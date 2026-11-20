#!/usr/bin/env bash
# Cleanup for the "Beanstalk Standard: first environment" lab. Safe to run more than once.
set -uo pipefail
cd "$(dirname "$0")"; . ./common.sh
[ -f "$STATE" ] && . "$STATE"

echo "== environment and application"
st=$(aws elasticbeanstalk describe-environments --environment-names $ENV_NAME --query 'Environments[0].Status' --output text 2>/dev/null)
if [ -n "$st" ] && [ "$st" != None ] && [ "$st" != Terminated ]; then
  ENV_ID=${ENV_ID:-$(aws elasticbeanstalk describe-environments --environment-names $ENV_NAME --query 'Environments[0].EnvironmentId' --output text)}
  # Elastic Beanstalk only terminates an environment that is Ready (or already terminating).
  case "$st" in Launching|Updating) echo "   $ENV_NAME is $st; waiting until it is Ready"; ./wait-env.sh Ready 3600 ;; esac
  [ "$st" != Terminating ] && aws elasticbeanstalk terminate-environment --environment-name $ENV_NAME >/dev/null && echo "   terminating $ENV_NAME"
  ./wait-env.sh Terminated 1800 || { echo "   environment did not terminate; check its events in the console" >&2; exit 1; }
fi
if aws elasticbeanstalk describe-applications --application-names $APP --query 'Applications[0].ApplicationName' --output text 2>/dev/null | grep -q $APP; then
  aws elasticbeanstalk delete-application --application-name $APP --terminate-env-by-force && echo "   deleted application $APP and its versions"
fi

echo "== Elastic Beanstalk's own stack for the environment"
if [ -n "${ENV_ID:-}" ]; then
  s=$(aws cloudformation describe-stacks --stack-name "awseb-$ENV_ID-stack" --query 'Stacks[0].StackStatus' --output text 2>&1)
  if echo "$s" | grep -q 'does not exist'; then echo "   awseb-$ENV_ID-stack is gone"
  else echo "   waiting for awseb-$ENV_ID-stack ($s)"; aws cloudformation wait stack-delete-complete --stack-name "awseb-$ENV_ID-stack" || true; fi
  ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
  aws s3 rm "s3://elasticbeanstalk-$AWS_REGION-$ACCOUNT/resources/environments/$ENV_ID/" --recursive --only-show-errors
  aws s3 rm "s3://elasticbeanstalk-$AWS_REGION-$ACCOUNT/resources/environments/logs/" --recursive --exclude '*' --include "*/$ENV_ID/*" --only-show-errors
fi

echo "== lab stack (VPC, repository, bucket, roles)"
B=$(out Bucket 2>/dev/null)
[ -n "$B" ] && [ "$B" != None ] && aws s3 rm "s3://$B" --recursive --only-show-errors && echo "   emptied $B"
aws cloudformation delete-stack --stack-name $STACK
if aws cloudformation wait stack-delete-complete --stack-name $STACK; then echo "   stack $STACK deleted"
else echo "   stack deletion failed: open the stack's Events tab in the CloudFormation console" >&2; exit 1; fi
echo "Now run ./verify-cleanup.sh"
