#!/usr/bin/env bash
# The EKS Auto Mode lab says our test account "was not allowed to create Network Load Balancers". This checks
# whether that is still true: it tries to create one internal NLB in a throwaway VPC and deletes it at once.
#
# COST: under US$0.01. An NLB for a minute or two (about US$0.0252 per hour in eu-west-2).
# Needs: AWS CLI v2. Creates a throwaway VPC from ../shared/public-vpc.yaml. Uses AWS_REGION (default eu-west-2).
set -uo pipefail
export AWS_REGION=${AWS_REGION:-eu-west-2}
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
mask() { sed -E "s/$ACCOUNT/111122223333/g"; }
echo "== $(date -u +%FT%TZ) $AWS_REGION, $(aws --version 2>&1 | cut -d' ' -f1)"
# A throwaway VPC with two subnets (the Region may have no default VPC).
trap 'aws cloudformation delete-stack --stack-name atlas-nlb-check-vpc; aws cloudformation wait stack-delete-complete --stack-name atlas-nlb-check-vpc && echo "deleted VPC stack"' EXIT
aws cloudformation deploy --stack-name atlas-nlb-check-vpc --template-file "$(dirname "$0")/../shared/public-vpc.yaml" --tags project=container-atlas >/dev/null
vout() { aws cloudformation describe-stacks --stack-name atlas-nlb-check-vpc --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text; }
SUBNETS="$(vout SubnetA) $(vout SubnetB)"
echo "subnets: $SUBNETS"
if ARN=$(aws elbv2 create-load-balancer --name atlas-nlb-check --type network --scheme internal --subnets $SUBNETS \
    --tags Key=project,Value=container-atlas --query 'LoadBalancers[0].LoadBalancerArn' --output text 2>&1); then
  echo "created a Network Load Balancer: allowed"
  aws elbv2 delete-load-balancer --load-balancer-arn "$ARN" && echo "deleted it"
  sleep 20
  echo "left: $(aws elbv2 describe-load-balancers --names atlas-nlb-check --query 'length(LoadBalancers)' --output text 2>/dev/null || echo 0)"
else
  echo "refused:"; echo "$ARN" | mask
fi
