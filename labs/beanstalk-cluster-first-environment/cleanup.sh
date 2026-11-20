#!/usr/bin/env bash
# Cleanup for the "Beanstalk Cluster: first environment" lab. Safe to run more than once.
#
# Two phases, because Elastic Beanstalk deletes the EKS cluster it created about THREE HOURS after the
# last environment on those subnets is terminated, and charges continue until it's gone:
#   1. now: terminate the environment, delete the application, the lab's log streams and deployment logs
#   2. after Beanstalk has deleted its cluster: delete the lab stack (VPC, ECR repository, IAM roles)
# By default this script waits for phase 2 (up to 4 hours). Run with NO_WAIT=1 to do phase 1 only,
# then run it again later.
set -uo pipefail
cd "$(dirname "$0")"; . ./common.sh; need_cli
[ -f "$STATE" ] && . "$STATE"
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)

echo "== phase 1: environment and application"
st=$(aws elasticbeanstalk describe-environments --environment-names $ENV_NAME --query 'Environments[0].Status' --output text 2>/dev/null)
if [ -n "$st" ] && [ "$st" != None ] && [ "$st" != Terminated ]; then
  ENV_ID=${ENV_ID:-$(aws elasticbeanstalk describe-environments --environment-names $ENV_NAME --query 'Environments[0].EnvironmentId' --output text)}
  # Beanstalk only terminates an environment that is Ready (or already Terminated).
  case "$st" in Launching|Updating) echo "   $ENV_NAME is $st; waiting until it is Ready"; ./wait-env.sh Ready 3600 ;; esac
  [ "$st" != Terminating ] && aws elasticbeanstalk terminate-environment --environment-name $ENV_NAME >/dev/null && echo "   terminating $ENV_NAME"
  ./wait-env.sh Terminated 1800 || { echo "   environment did not terminate; check its events in the console" >&2; exit 1; }
fi
if aws elasticbeanstalk describe-applications --application-names $APP --query 'Applications[0].ApplicationName' --output text 2>/dev/null | grep -q $APP; then
  aws elasticbeanstalk delete-application --application-name $APP --terminate-env-by-force && echo "   deleted application $APP and its versions"
fi

echo "== phase 1: the lab's own log streams and deployment logs (the log groups are shared, so they stay)"
for g in /aws/elasticbeanstalk/application/logs /aws/elasticbeanstalk/application/metrics /aws/elasticbeanstalk/infrastructure/logs /aws/elasticbeanstalk/infrastructure/metrics; do
  for s in $(aws logs describe-log-streams --log-group-name $g --query "logStreams[?contains(logStreamName,'$ENV_NAME')${ENV_ID:+ || contains(logStreamName,'$ENV_ID')}].logStreamName" --output text 2>/dev/null); do
    aws logs delete-log-stream --log-group-name $g --log-stream-name "$s" && echo "   deleted log stream $g $s"
  done
done
if [ -n "${ENV_ID:-}" ]; then
  aws s3 rm "s3://elasticbeanstalk-$AWS_REGION-$ACCOUNT/resources/environments/logs/deployments/$ENV_ID/" --recursive --only-show-errors && echo "   deleted deployment logs for $ENV_ID"
  aws s3 rm "s3://elasticbeanstalk-$AWS_REGION-$ACCOUNT/resources/environments/$ENV_ID/" --recursive --only-show-errors
fi

echo "== phase 2: wait for Beanstalk to delete its EKS cluster, then delete the lab stack"
# Report Beanstalk clusters that use the lab VPC. Exit 2 when AWS can't be asked (for example, no network):
# an unanswered question must never look like "no cluster", or the stack (and the roles the cluster
# still needs) would be deleted too early.
clusters() {
  local vpc names c v
  vpc=$(aws ec2 describe-vpcs --filters Name=tag:lab,Values=beanstalk-cluster-first-environment --query 'Vpcs[0].VpcId' --output text) || return 2
  [ "$vpc" = None ] && vpc=""
  if [ -n "$vpc" ]; then
    names=$(aws eks list-clusters --query 'clusters[?starts_with(@,`beanstalk-cluster-`)]' --output text) || return 2
    for c in $names; do
      v=$(aws eks describe-cluster --name "$c" --query cluster.resourcesVpcConfig.vpcId --output text 2>&1) ||
        { echo "$v" | grep -q ResourceNotFoundException && continue; return 2; }
      [ "$v" = "$vpc" ] && echo "$c"
    done
  fi
  if [ -n "${CLUSTER:-}" ]; then
    v=$(aws cloudformation describe-stacks --stack-name "$CLUSTER" --query 'Stacks[0].StackStatus' --output text 2>&1)
    if [ $? -eq 0 ]; then [ "$v" != DELETE_COMPLETE ] && echo "$CLUSTER"
    else echo "$v" | grep -q 'does not exist' || return 2; fi
  fi
  return 0
}
t0=$(date +%s); max=${WAIT_SECONDS:-14400}
while :; do
  c=$(clusters); rc=$?
  c=$(echo "$c" | sort -u | tr '\n' ' '); c=${c% }
  if [ $rc -eq 0 ] && [ -z "$c" ]; then break; fi
  [ $rc -ne 0 ] && c="(couldn't check: AWS didn't answer)"
  if [ "${NO_WAIT:-0}" = 1 ]; then
    echo "   Beanstalk's cluster still exists or couldn't be checked: $c"
    echo "   It is deleted about 3 hours after the environment was terminated. Run ./cleanup.sh again after that."; exit 0
  fi
  if [ $(( $(date +%s) - t0 )) -ge "$max" ]; then
    echo "   still waiting after ${max}s: $c. Don't delete Beanstalk's cluster yourself; see the lab's manual cleanup section." >&2; exit 1
  fi
  echo "   [$(( ($(date +%s) - t0) / 60 )) min] waiting for Beanstalk to delete its cluster: $c"
  sleep 300
done
echo "   no Beanstalk cluster left in the lab VPC"
aws cloudformation delete-stack --stack-name $STACK
if aws cloudformation wait stack-delete-complete --stack-name $STACK; then
  echo "   stack $STACK deleted"
else
  echo "   stack deletion failed: open the stack's Events tab in the CloudFormation console" >&2; exit 1
fi
echo "Now run ./verify-cleanup.sh"
