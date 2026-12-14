# shellcheck shell=bash
# shellcheck disable=SC2034 # These values are read by the scripts that source this file.
# Shared settings for the lab scripts. Source it; don't run it.
export AWS_REGION=${AWS_REGION:-eu-west-2}
# Retry AWS API calls through short network interruptions.
export AWS_RETRY_MODE=standard AWS_MAX_ATTEMPTS=10
STACK=atlas-lab-ebc
APP=atlas-lab-ebc
ENV_NAME=atlas-lab-ebc-orders
STATE=${STATE:-$(dirname "${BASH_SOURCE[0]}")/.state}   # remembers the environment ID and cluster name for cleanup
# Beanstalk Cluster support arrived in AWS CLI 2.36.47.
need_cli() {
  local v; v=$(aws --version 2>&1 | sed -E 's#^aws-cli/([0-9.]+).*#\1#')
  if [ "$(printf '%s\n%s\n' 2.36.47 "$v" | sort -V | head -1)" != 2.36.47 ]; then
    echo "AWS CLI $v is too old for Beanstalk Cluster; install 2.36.47 or later." >&2; exit 1
  fi
}
out() { aws cloudformation describe-stacks --stack-name $STACK --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text; }
