# shellcheck shell=bash
# shellcheck disable=SC2034 # These values are read by the scripts that source this file.
# Shared settings for the lab scripts. Source it; don't run it.
export AWS_REGION=${AWS_REGION:-eu-west-2}
export AWS_RETRY_MODE=standard AWS_MAX_ATTEMPTS=10
STACK=atlas-lab-ebs
APP=atlas-lab-ebs
ENV_NAME=atlas-lab-ebs-orders
STATE=${STATE:-$(dirname "${BASH_SOURCE[0]}")/.state}   # remembers the environment ID for cleanup
out() { aws cloudformation describe-stacks --stack-name $STACK --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text; }
