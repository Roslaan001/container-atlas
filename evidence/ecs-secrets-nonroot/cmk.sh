#!/usr/bin/env bash
# Does an ECS task need kms:Decrypt for a secret encrypted with a customer managed KMS key? Creates a key and a
# Secrets Manager secret encrypted with it, then runs a Fargate task whose execution role may read the secret but
# has no kms:Decrypt, and again after kms:Decrypt on the key is added.
#
# COST: under US$0.25. The key costs US$1 a month, prorated, until it's deleted: AWS requires a waiting period of at
# least 7 days, so it's scheduled for deletion at the end (7 days). Two short Fargate tasks (0.25 vCPU) in a
# throwaway VPC with public IPs, and a secret deleted without a recovery window. Never prints the secret's value.
# Needs: AWS CLI v2, openssl. Creates a throwaway VPC from ../shared/public-vpc.yaml. Uses AWS_REGION (default eu-west-2).
set -uo pipefail
export AWS_REGION=${AWS_REGION:-eu-west-2}
N=atlas-cmk-evidence
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
exec > >(sed -u "s/$ACCOUNT/111122223333/g") 2>&1
el() { echo "[$(date -u +%T)] $*"; }
cleanup() {
  el "cleanup"
  aws ecs delete-cluster --cluster $N >/dev/null 2>&1 && echo "deleted cluster"
  for arn in $(aws ecs list-task-definitions --family-prefix $N --query 'taskDefinitionArns[]' --output text); do
    aws ecs deregister-task-definition --task-definition "$arn" >/dev/null; aws ecs delete-task-definitions --task-definitions "$arn" >/dev/null
  done
  aws secretsmanager delete-secret --secret-id $N --force-delete-without-recovery >/dev/null 2>&1 && echo "deleted secret"
  aws iam delete-role-policy --role-name $N --policy-name read-secret >/dev/null 2>&1
  aws iam delete-role-policy --role-name $N --policy-name decrypt >/dev/null 2>&1
  aws iam detach-role-policy --role-name $N --policy-arn arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy >/dev/null 2>&1
  aws iam delete-role --role-name $N >/dev/null 2>&1 && echo "deleted role"
  aws logs delete-log-group --log-group-name /container-atlas/$N >/dev/null 2>&1 && echo "deleted log group"
  aws cloudformation delete-stack --stack-name $N-vpc && aws cloudformation wait stack-delete-complete --stack-name $N-vpc && echo "deleted VPC stack"
  [ -n "${KEY:-}" ] && aws kms schedule-key-deletion --key-id "$KEY" --pending-window-in-days 7 --query DeletionDate --output text | sed 's/^/key scheduled for deletion on /'
}
trap cleanup EXIT

el "$AWS_REGION, $(aws --version 2>&1 | cut -d' ' -f1)"
KEY=$(aws kms create-key --description "Container Atlas evidence: secret encrypted with a customer managed key" \
  --tags TagKey=project,TagValue=container-atlas --query KeyMetadata.KeyId --output text)
echo "created a customer managed key"
SECRET=$(aws secretsmanager create-secret --name $N --kms-key-id "$KEY" --secret-string "$(openssl rand -hex 16)" \
  --tags Key=project,Value=container-atlas --query ARN --output text)
echo "created a secret encrypted with it"
aws iam create-role --role-name $N --tags Key=project,Value=container-atlas --assume-role-policy-document \
  '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"ecs-tasks.amazonaws.com"},"Action":"sts:AssumeRole"}]}' >/dev/null
aws iam attach-role-policy --role-name $N --policy-arn arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy
aws iam put-role-policy --role-name $N --policy-name read-secret --policy-document \
  "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Action\":\"secretsmanager:GetSecretValue\",\"Resource\":\"$SECRET\"}]}"
ROLE=$(aws iam get-role --role-name $N --query Role.Arn --output text)
aws logs create-log-group --log-group-name /container-atlas/$N --tags project=container-atlas
aws logs put-retention-policy --log-group-name /container-atlas/$N --retention-in-days 1
aws ecs create-cluster --cluster-name $N --tags key=project,value=container-atlas >/dev/null
# A throwaway VPC with public subnets (the Region may have no default VPC).
aws cloudformation deploy --stack-name $N-vpc --template-file "$(dirname "$0")/../shared/public-vpc.yaml" --tags project=container-atlas >/dev/null
vout() { aws cloudformation describe-stacks --stack-name $N-vpc --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text; }
SUBNET=$(vout SubnetA); SG=$(vout SecurityGroup)
sleep 15   # let the new role propagate
python3 -I - "$N" "$ROLE" "$SECRET" "$AWS_REGION" > /tmp/$N-td.json <<'PY'
import json, sys
n, role, secret, region = sys.argv[1:]
print(json.dumps({"family": n, "requiresCompatibilities": ["FARGATE"], "networkMode": "awsvpc", "cpu": "256", "memory": "512",
  "executionRoleArn": role, "tags": [{"key": "project", "value": "container-atlas"}],
  "containerDefinitions": [{"name": "app", "image": "public.ecr.aws/docker/library/busybox:stable", "essential": True,
    # Prints only whether the secret arrived and its length, never the value.
    "command": ["sh", "-c", 'echo "DB_PASSWORD received, length ${#DB_PASSWORD}"'],
    "secrets": [{"name": "DB_PASSWORD", "valueFrom": secret}],
    "logConfiguration": {"logDriver": "awslogs", "options": {"awslogs-group": "/container-atlas/" + n, "awslogs-region": region, "awslogs-stream-prefix": "app"}}}]}))
PY
aws ecs register-task-definition --cli-input-json "file:///tmp/$N-td.json" >/dev/null

runtask() {
  local t; t=$(aws ecs run-task --cluster $N --launch-type FARGATE --task-definition $N \
    --network-configuration "awsvpcConfiguration={subnets=[$SUBNET],securityGroups=[$SG],assignPublicIp=ENABLED}" \
    --query 'tasks[0].taskArn' --output text)
  aws ecs wait tasks-stopped --cluster $N --tasks "$t"
  aws ecs describe-tasks --cluster $N --tasks "$t" --query 'tasks[0].{stopCode:stopCode,stoppedReason:stoppedReason,exitCode:containers[0].exitCode}' --output json
  aws logs get-log-events --log-group-name /container-atlas/$N --log-stream-name "app/app/${t##*/}" --query 'events[].message' --output text 2>/dev/null
}

el "run 1: execution role may read the secret, no kms:Decrypt"
runtask
el "run 2: kms:Decrypt on the key added to the execution role"
aws iam put-role-policy --role-name $N --policy-name decrypt --policy-document \
  "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Action\":\"kms:Decrypt\",\"Resource\":\"arn:aws:kms:$AWS_REGION:$ACCOUNT:key/$KEY\"}]}"
sleep 15
runtask
