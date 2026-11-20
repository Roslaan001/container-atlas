#!/usr/bin/env bash
# Measures a Fargate task in a private subnet, pulling from a private ECR repository, three ways:
#   1. no outbound path at all, 2. VPC endpoints only, 3. a NAT gateway only.
#
# COST: about US$0.02. A NAT gateway (US$0.05/h) and three interface endpoints (US$0.011/h each) exist for
# about 10 minutes each, plus a public IPv4 address for the NAT gateway and three short Fargate tasks.
# Everything is deleted at the end, including on failure.
#
# Needs: AWS CLI v2, python3, Podman (or Docker as "podman"). Uses AWS_REGION (default eu-west-2).
set -euo pipefail
cd "$(dirname "$0")"
export AWS_REGION=${AWS_REGION:-eu-west-2}
STACK=atlas-ecs-private; CLUSTER=atlas-private; LOGS=/container-atlas/ecs-private; FAMILY=atlas-private-check
OUT=${OUT:-$(mktemp -d)}; mkdir -p "$OUT"
ENDPOINTS=(); NAT=""; EIP=""
t0=$(date +%s); el() { echo "[$(( $(date +%s) - t0 ))s] $*"; }

delete_endpoints() {
  [ ${#ENDPOINTS[@]} -gt 0 ] || return 0
  aws ec2 delete-vpc-endpoints --vpc-endpoint-ids "${ENDPOINTS[@]}" >/dev/null
  for i in $(seq 60); do
    n=$(aws ec2 describe-vpc-endpoints --vpc-endpoint-ids "${ENDPOINTS[@]}" --query "length(VpcEndpoints[?State!='deleted'])" --output text 2>/dev/null || echo 0)
    [ "$n" = 0 ] && break; sleep 10
  done
  ENDPOINTS=()
}
delete_nat() {
  [ -n "$NAT" ] || return 0
  aws ec2 delete-route --route-table-id "$(out PrivateRouteTable)" --destination-cidr-block 0.0.0.0/0 2>/dev/null || true
  aws ec2 delete-nat-gateway --nat-gateway-id "$NAT" >/dev/null
  aws ec2 wait nat-gateway-deleted --nat-gateway-ids "$NAT" 2>/dev/null || sleep 60
  [ -n "$EIP" ] && aws ec2 release-address --allocation-id "$EIP"
  NAT=""; EIP=""
}
cleanup() {
  echo "== cleanup"
  delete_endpoints || true
  delete_nat || true
  for arn in $(aws ecs list-task-definitions --family-prefix "$FAMILY" --status ACTIVE --query 'taskDefinitionArns[]' --output text); do
    aws ecs deregister-task-definition --task-definition "$arn" >/dev/null
    aws ecs delete-task-definitions --task-definitions "$arn" >/dev/null || true
  done
  aws cloudformation delete-stack --stack-name "$STACK"
  aws cloudformation wait stack-delete-complete --stack-name "$STACK" && echo "stack $STACK deleted"
  echo "Results kept in $OUT"
}
trap cleanup EXIT

el "deploying $STACK"
aws cloudformation deploy --stack-name "$STACK" --template-file stack.yaml --capabilities CAPABILITY_IAM --tags project=container-atlas >/dev/null
out() { aws cloudformation describe-stacks --stack-name "$STACK" --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text; }
VPC=$(out VpcId); PRIV=$(out PrivateSubnet); PUB=$(out PublicSubnet); RT=$(out PrivateRouteTable)
TSG=$(out TaskSecurityGroup); ESG=$(out EndpointSecurityGroup); REPO=$(out RepositoryUri)

el "copying the python image into the private repository"
podman pull -q --platform linux/amd64 public.ecr.aws/docker/library/python:3.13-alpine >/dev/null
podman tag public.ecr.aws/docker/library/python:3.13-alpine "$REPO:3.13-alpine"
aws ecr get-login-password | podman login --username AWS --password-stdin "${REPO%%/*}" >/dev/null
podman push -q "$REPO:3.13-alpine" >/dev/null
python3 -I - "$(out ExecutionRoleArn)" "$AWS_REGION" "$LOGS" "$REPO:3.13-alpine" "$FAMILY" "$OUT" <<'PY'
import json, sys
role, region, logs, image, family, out = sys.argv[1:]
json.dump({"family": family, "requiresCompatibilities": ["FARGATE"], "networkMode": "awsvpc", "cpu": "256", "memory": "512",
  "executionRoleArn": role, "runtimePlatform": {"cpuArchitecture": "X86_64", "operatingSystemFamily": "LINUX"},
  "containerDefinitions": [{"name": "check", "image": image, "essential": True,
    "command": ["python", "-c", open("app/check.py").read()],
    "logConfiguration": {"logDriver": "awslogs", "options": {"awslogs-group": logs, "awslogs-region": region, "awslogs-stream-prefix": "check"}}}]},
  open(f"{out}/td.json", "w"))
PY
aws ecs register-task-definition --cli-input-json "file://$OUT/td.json" >/dev/null

run_and_report() {   # $1 = label
  local t; t=$(aws ecs run-task --cluster "$CLUSTER" --launch-type FARGATE --task-definition "$FAMILY" \
    --network-configuration "awsvpcConfiguration={subnets=[$PRIV],securityGroups=[$TSG],assignPublicIp=DISABLED}" \
    --tags key=project,value=container-atlas --query 'tasks[0].taskArn' --output text)
  local s; s=$(date +%s)
  aws ecs wait tasks-stopped --cluster "$CLUSTER" --tasks "$t" 2>/dev/null || aws ecs wait tasks-stopped --cluster "$CLUSTER" --tasks "$t"
  el "$1: task stopped after $(( $(date +%s) - s ))s"
  aws ecs describe-tasks --cluster "$CLUSTER" --tasks "$t" \
    --query 'tasks[0].{stopCode:stopCode,stoppedReason:stoppedReason,exitCode:containers[0].exitCode}' --output json \
    | sed -E 's/[0-9]{12}/111122223333/g'
  sleep 10
  aws logs get-log-events --log-group-name "$LOGS" --log-stream-name "check/check/${t##*/}" \
    --query 'events[].message' --output text 2>/dev/null | tr '\t' '\n' || echo "(no logs)"
}

el "phase 1: private subnet, no route out, no endpoints"
run_and_report "no outbound path"

el "phase 2: VPC endpoints for ECR (api, dkr), CloudWatch Logs, and an S3 gateway endpoint"
s=$(date +%s)
for svc in ecr.api ecr.dkr logs; do
  ENDPOINTS+=("$(aws ec2 create-vpc-endpoint --vpc-id "$VPC" --vpc-endpoint-type Interface --service-name "com.amazonaws.$AWS_REGION.$svc" \
    --subnet-ids "$PRIV" --security-group-ids "$ESG" --private-dns-enabled \
    --tag-specifications "ResourceType=vpc-endpoint,Tags=[{Key=project,Value=container-atlas}]" --query 'VpcEndpoint.VpcEndpointId' --output text)")
done
ENDPOINTS+=("$(aws ec2 create-vpc-endpoint --vpc-id "$VPC" --vpc-endpoint-type Gateway --service-name "com.amazonaws.$AWS_REGION.s3" \
  --route-table-ids "$RT" --tag-specifications "ResourceType=vpc-endpoint,Tags=[{Key=project,Value=container-atlas}]" --query 'VpcEndpoint.VpcEndpointId' --output text)")
until [ "$(aws ec2 describe-vpc-endpoints --vpc-endpoint-ids "${ENDPOINTS[@]}" --query "length(VpcEndpoints[?State!='available'])" --output text)" = 0 ]; do sleep 10; done
el "endpoints available after $(( $(date +%s) - s ))s"
aws ec2 describe-route-tables --route-table-ids "$RT" --query 'RouteTables[0].Routes[].[DestinationCidrBlock || DestinationPrefixListId,GatewayId]' --output text
run_and_report "endpoints only"
delete_endpoints; el "endpoints deleted"

el "phase 3: a NAT gateway and a default route, no endpoints"
s=$(date +%s)
EIP=$(aws ec2 allocate-address --domain vpc --tag-specifications "ResourceType=elastic-ip,Tags=[{Key=project,Value=container-atlas}]" --query AllocationId --output text)
NAT=$(aws ec2 create-nat-gateway --subnet-id "$PUB" --allocation-id "$EIP" \
  --tag-specifications "ResourceType=natgateway,Tags=[{Key=project,Value=container-atlas}]" --query 'NatGateway.NatGatewayId' --output text)
aws ec2 wait nat-gateway-available --nat-gateway-ids "$NAT"
aws ec2 create-route --route-table-id "$RT" --destination-cidr-block 0.0.0.0/0 --nat-gateway-id "$NAT" >/dev/null
el "NAT gateway available after $(( $(date +%s) - s ))s"
run_and_report "NAT gateway only"
