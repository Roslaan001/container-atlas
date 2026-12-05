#!/usr/bin/env bash
# Maintainer script to run the learner workflow and cleanup for future AWS re-verification.
# Maintainers use this script to verify deployment, image update, cleanup and read-only cleanup checks.
set -euo pipefail
cd "$(dirname "$0")"
export AWS_REGION=${AWS_REGION:-eu-west-2}
STACK_NAME=${STACK_NAME:-atlas-lab-ecs-standard}
V1=public.ecr.aws/nginx/nginx@sha256:72c9b856fee09b02f9e5ee29ab2b55ae9a3c3b59cf094baef1d05f5914d8cb17
V2=public.ecr.aws/nginx/nginx@sha256:991f8a1a4e934b6054dce54482f57b3b1e63f56b8471d5b808d927aaeed91d2e

cleanup_on_exit() {
  result=$?
  trap - EXIT
  ./cleanup.sh || echo "Cleanup failed; inspect CloudFormation Events and run ./cleanup.sh again." >&2
  ./verify-cleanup.sh || echo "Verification found leftovers; follow the lab's cleanup steps." >&2
  exit "$result"
}
trap cleanup_on_exit EXIT

aws cloudformation deploy --stack-name "$STACK_NAME" --template-file stack.yaml \
  --capabilities CAPABILITY_IAM --parameter-overrides "Image=$V1" \
  --tags project=container-atlas lab=ecs-standard-fargate-service

out() {
  aws cloudformation describe-stacks --stack-name "$STACK_NAME" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue | [0]" --output text
}
CLUSTER=$(out ClusterName)
SERVICE=$(out ServiceName)
DNS=$(out LoadBalancerDnsName)

aws ecs wait services-stable --cluster "$CLUSTER" --services "$SERVICE"
curl --fail --silent --show-error --retry 12 --retry-connrefused --retry-delay 5 "http://$DNS/" >/dev/null
curl --fail --silent --show-error --head "http://$DNS/" | grep -qi 'server: nginx/1.29.8'

aws cloudformation deploy --stack-name "$STACK_NAME" --template-file stack.yaml \
  --capabilities CAPABILITY_IAM --parameter-overrides "Image=$V2" \
  --tags project=container-atlas lab=ecs-standard-fargate-service
aws ecs wait services-stable --cluster "$CLUSTER" --services "$SERVICE"
curl --fail --silent --show-error --retry 12 --retry-connrefused --retry-delay 5 "http://$DNS/" >/dev/null
curl --fail --silent --show-error --head "http://$DNS/" | grep -qi 'server: nginx/1.30.7'

./cleanup.sh
./verify-cleanup.sh
trap - EXIT
