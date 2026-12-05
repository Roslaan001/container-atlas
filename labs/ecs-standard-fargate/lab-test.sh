#!/usr/bin/env bash
# Deploy the standard ECS service, verify a rolling task-definition update, and clean up.
set -Eeuo pipefail
cd "$(dirname "$0")"
export AWS_REGION=${AWS_REGION:-eu-west-2}
STACK_NAME=${STACK_NAME:-atlas-lab-ecs-standard}
CLUSTER_NAME=${CLUSTER_NAME:-atlas-lab-ecs-standard}
SERVICE_NAME=${SERVICE_NAME:-atlas-lab-ecs-standard-web}
VPC_ID=${VPC_ID:-}
SUBNET_A=${SUBNET_A:-}
SUBNET_B=${SUBNET_B:-}
created=0

if [[ -z "$VPC_ID" || -z "$SUBNET_A" || -z "$SUBNET_B" ]]; then
  echo "Set VPC_ID, SUBNET_A, and SUBNET_B to an existing VPC and two public subnets in different AZs." >&2
  exit 2
fi
if [[ "$SUBNET_A" == "$SUBNET_B" ]]; then
  echo "SUBNET_A and SUBNET_B must be different subnets." >&2
  exit 2
fi
SUBNET_INFO=$(aws ec2 describe-subnets --subnet-ids "$SUBNET_A" "$SUBNET_B" \
  --query 'Subnets[].{id:SubnetId,vpc:VpcId,az:AvailabilityZone,public:MapPublicIpOnLaunch}' --output json)
if ! python3 -c 'import json,sys; d=json.load(sys.stdin); sys.exit(0 if len(d)==2 and all(x["vpc"]==sys.argv[1] and x["public"] for x in d) and d[0]["az"] != d[1]["az"] else 1)' "$VPC_ID" <<< "$SUBNET_INFO"; then
  echo "The selected subnets must belong to VPC_ID, map public IPs on launch, and be in different AZs." >&2
  exit 2
fi
ROUTE_INFO=$(aws ec2 describe-route-tables --filters "Name=vpc-id,Values=$VPC_ID" \
  --query 'RouteTables[].{main:Associations[?Main==`true`].Main|[0],subnets:Associations[?SubnetId!=`null`].SubnetId,routes:Routes[?DestinationCidrBlock==`0.0.0.0/0`].GatewayId}' --output json)
if ! python3 -c 'import json,sys; tables=json.load(sys.stdin); ids=set(sys.argv[1:]); main=next((t for t in tables if t["main"]),{}); ok=True
for subnet in ids:
 t=next((x for x in tables if subnet in (x["subnets"] or [])),main)
 if not any((g or "").startswith("igw-") for g in (t.get("routes") or [])): ok=False
sys.exit(0 if ok else 1)' <<< "$ROUTE_INFO" "$SUBNET_A" "$SUBNET_B"; then
  echo "Each selected subnet must have a default route to an internet gateway." >&2
  exit 2
fi

if aws cloudformation describe-stacks --stack-name "$STACK_NAME" >/dev/null 2>&1; then
  echo "ERROR: $STACK_NAME already exists. Inspect it and remove it before running this test." >&2
  exit 1
fi
if CLUSTERS=$(aws ecs describe-clusters --clusters "$CLUSTER_NAME" \
  --query "clusters[?status=='ACTIVE'].clusterName" --output text 2>/dev/null) && [[ -n "$CLUSTERS" ]]; then
  echo "ERROR: ECS cluster $CLUSTER_NAME already exists. Inspect it before running this test." >&2
  exit 1
fi
if DEFINITIONS=$(aws ecs list-task-definitions --family-prefix atlas-lab-ecs-standard-web \
  --status ACTIVE --query 'taskDefinitionArns[]' --output text 2>/dev/null) && [[ -n "$DEFINITIONS" ]]; then
  echo "ERROR: active task definitions for atlas-lab-ecs-standard-web already exist. Inspect them before running this test." >&2
  exit 1
fi
if LOAD_BALANCERS=$(aws elbv2 describe-load-balancers --query \
  "LoadBalancers[?LoadBalancerName=='atlas-lab-ecs-standard-alb'].LoadBalancerName" --output text 2>/dev/null) && [[ -n "$LOAD_BALANCERS" ]]; then
  echo "ERROR: load balancer atlas-lab-ecs-standard-alb already exists. Inspect it before running this test." >&2
  exit 1
fi

cleanup_on_exit() {
  local result=$?
  trap - EXIT
  if [[ "$created" == 1 ]]; then
    ./cleanup.sh || echo "cleanup failed; run ./cleanup.sh manually" >&2
    ./verify-cleanup.sh || echo "cleanup verification failed; inspect the resources listed above" >&2
  fi
  exit "$result"
}
trap cleanup_on_exit EXIT

created=1
aws cloudformation deploy --stack-name "$STACK_NAME" --template-file stack.yaml \
  --capabilities CAPABILITY_IAM \
  --parameter-overrides VpcId="$VPC_ID" PublicSubnetA="$SUBNET_A" PublicSubnetB="$SUBNET_B" \
  --tags project=container-atlas lab=ecs-standard-fargate

output() {
  aws cloudformation describe-stacks --stack-name "$STACK_NAME" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue | [0]" --output text
}
ENDPOINT="http://$(output LoadBalancerDnsName)"
V1_TASK_DEFINITION=$(output TaskDefinitionV1Arn)
V2_TASK_DEFINITION=$(output TaskDefinitionV2Arn)

check_release() {
  local expected="$1" page=""
  for _ in $(seq 1 36); do
    if page=$(curl --fail --silent "$ENDPOINT/" 2>/dev/null) && grep -Fq "Container Atlas standard ECS release $expected" <<< "$page"; then
      printf '%s\n' "$page"
      return 0
    fi
    sleep 5
  done
  echo "ERROR: release $expected did not become available at $ENDPOINT" >&2
  return 1
}

aws ecs wait services-stable --cluster "$CLUSTER_NAME" --services "$SERVICE_NAME"
check_release 1
printf 'initial task definition: %s\n' "$V1_TASK_DEFINITION"

aws ecs update-service --cluster "$CLUSTER_NAME" --service "$SERVICE_NAME" \
  --task-definition "$V2_TASK_DEFINITION" --query 'service.deployments[].{status:status,taskDefinition:taskDefinition,desired:desiredCount}' --output table
aws ecs wait services-stable --cluster "$CLUSTER_NAME" --services "$SERVICE_NAME"
check_release 2
printf 'updated task definition: %s\n' "$V2_TASK_DEFINITION"
aws ecs describe-services --cluster "$CLUSTER_NAME" --services "$SERVICE_NAME" \
  --query 'services[0].deployments[].{status:status,taskDefinition:taskDefinition,running:runningCount,desired:desiredCount}' --output table

./cleanup.sh
created=0
trap - EXIT
./verify-cleanup.sh
