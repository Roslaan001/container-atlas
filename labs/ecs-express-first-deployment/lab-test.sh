#!/usr/bin/env bash
# Maintainer script: runs the whole lab non-interactively, including cleanup, so the lab can be
# re-verified in AWS. Mirrors the commands on the lab page. Takes about 30 minutes.
set -euo pipefail
cd "$(dirname "$0")"
export AWS_REGION=${AWS_REGION:-eu-west-2}
V1=public.ecr.aws/nginx/nginx@sha256:72c9b856fee09b02f9e5ee29ab2b55ae9a3c3b59cf094baef1d05f5914d8cb17   # nginx 1.29.8
V2=public.ecr.aws/nginx/nginx@sha256:991f8a1a4e934b6054dce54482f57b3b1e63f56b8471d5b808d927aaeed91d2e   # nginx 1.30.7
trap './cleanup.sh; ./verify-cleanup.sh' EXIT
t0=$(date +%s); el() { echo "[$(( $(date +%s) - t0 ))s] $*"; }

el "step 1: deploy the stack"
aws cloudformation deploy --stack-name atlas-lab-express --template-file stack.yaml --capabilities CAPABILITY_IAM \
  --tags project=container-atlas lab=ecs-express-first-deployment >/dev/null
out() { aws cloudformation describe-stacks --stack-name atlas-lab-express --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text; }
SUBNETS=$(out SubnetIds); EXEC_ROLE=$(out ExecutionRoleArn); INFRA_ROLE=$(out InfrastructureRoleArn)

el "step 2: create the Express service"
ENDPOINT=$(aws ecs create-express-gateway-service \
  --cluster atlas-lab-express --service-name hello-express \
  --execution-role-arn "$EXEC_ROLE" --infrastructure-role-arn "$INFRA_ROLE" \
  --primary-container "image=${V1},containerPort=80" --health-check-path / \
  --cpu 256 --memory 512 --network-configuration "subnets=${SUBNETS}" \
  --scaling-target minTaskCount=1,maxTaskCount=2 \
  --tags key=project,value=container-atlas key=lab,value=ecs-express-first-deployment \
  --query 'service.activeConfigurations[0].ingressPaths[0].endpoint' --output text)
el "endpoint: $ENDPOINT"

el "step 3: wait for the first deployment"
aws ecs wait services-stable --cluster atlas-lab-express --services hello-express
el "service stable"
for _ in $(seq 1 30); do
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 --doh-url https://1.1.1.1/dns-query "$ENDPOINT/" || true)
  [ "$code" = 200 ] && break; sleep 10
done
el "HTTP $code, $(curl -sI --max-time 10 --doh-url https://1.1.1.1/dns-query "$ENDPOINT/" | grep -i '^server:' | tr -d '\r')"
[ "$code" = 200 ]

el "step 4: deploy version 2"
aws ecs update-express-gateway-service --service-arn "$(aws ecs describe-services --cluster atlas-lab-express --services hello-express --query 'services[0].serviceArn' --output text)" \
  --primary-container "image=${V2},containerPort=80" >/dev/null
ok=0; bad=0; seen=""
until aws ecs describe-services --cluster atlas-lab-express --services hello-express \
    --query "length(services[0].deployments)" --output text | grep -qx 1 \
  && aws ecs describe-services --cluster atlas-lab-express --services hello-express \
    --query "services[0].deployments[0].rolloutState" --output text | grep -qx COMPLETED; do
  s=$(curl -s -D - -o /dev/null --max-time 5 --doh-url https://1.1.1.1/dns-query "$ENDPOINT/" | tr -d '\r' | awk 'tolower($1)=="server:"{print $2} /^HTTP/{c=$2} END{print c}' | tr '\n' ' ')
  case "$s" in *200*) ok=$((ok+1));; *) bad=$((bad+1));; esac
  v=$(echo "$s" | grep -o 'nginx/[0-9.]*' || true); [[ " $seen " == *" $v "* ]] || seen="$seen $v"
  sleep 5
done
el "rollout complete: ok=$ok failed=$bad versions seen:$seen"
el "now serving: $(curl -sI --max-time 10 --doh-url https://1.1.1.1/dns-query "$ENDPOINT/" | grep -i '^server:' | tr -d '\r')"
el "step 5: cleanup (runs from the EXIT trap)"
