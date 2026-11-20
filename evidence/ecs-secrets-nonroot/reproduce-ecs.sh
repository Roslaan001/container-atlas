#!/usr/bin/env bash
# Measures how Amazon ECS on Fargate injects secrets, which role needs which permission, what a running task
# sees when a secret changes, and what running as a non-root user changes.
#
# COST: a few US cents. Six short Fargate tasks (0.25 vCPU / 512 MiB), a VPC with an internet gateway,
# one Secrets Manager secret (US$0.40 per month, prorated; deleted at the end without a recovery window)
# and one Parameter Store SecureString (no charge). Everything is deleted at the end, including on failure.
#
# Needs: AWS CLI v2, python3, openssl. Uses AWS_REGION (default eu-west-2). Never prints secret values.
set -euo pipefail
cd "$(dirname "$0")"
export AWS_REGION=${AWS_REGION:-eu-west-2}
STACK=atlas-ecs-secrets; CLUSTER=atlas-secrets; LOGS=/container-atlas/ecs-secrets
SECRET=atlas-evidence/db-password; PARAM=/atlas-evidence/api-url
OUT=${OUT:-$(mktemp -d)}; mkdir -p "$OUT"
FAMILIES=(atlas-sec-basic-role atlas-sec-scoped-role atlas-run-default atlas-run-uid1000 atlas-run-uid1000-readonly)

cleanup() {
  echo "== cleanup"
  for f in "${FAMILIES[@]}"; do
    for arn in $(aws ecs list-task-definitions --family-prefix "$f" --status ACTIVE --query 'taskDefinitionArns[]' --output text); do
      aws ecs deregister-task-definition --task-definition "$arn" >/dev/null
      aws ecs delete-task-definitions --task-definitions "$arn" >/dev/null || true
    done
  done
  aws cloudformation delete-stack --stack-name "$STACK"
  aws cloudformation wait stack-delete-complete --stack-name "$STACK" && echo "stack $STACK deleted"
  aws secretsmanager delete-secret --secret-id "$SECRET" --force-delete-without-recovery >/dev/null 2>&1 && echo "secret deleted"
  aws ssm delete-parameter --name "$PARAM" >/dev/null 2>&1 && echo "parameter deleted"
  echo "Results kept in $OUT"
}
trap cleanup EXIT

echo "== creating one secret and one SecureString parameter (values are random and never printed)"
V1=$(openssl rand -hex 16)
SECRET_ARN=$(aws secretsmanager create-secret --name "$SECRET" --secret-string "$V1" \
  --tags Key=project,Value=container-atlas --query ARN --output text)
aws ssm put-parameter --name "$PARAM" --type SecureString --value "https://api.example.internal/$(openssl rand -hex 4)" \
  --tags Key=project,Value=container-atlas >/dev/null
PARAM_ARN="arn:aws:ssm:$AWS_REGION:$(aws sts get-caller-identity --query Account --output text):parameter$PARAM"

echo "== deploying $STACK"
aws cloudformation deploy --stack-name "$STACK" --template-file stack.yaml --capabilities CAPABILITY_IAM \
  --parameter-overrides SecretArn="$SECRET_ARN" ParameterArn="$PARAM_ARN" --tags project=container-atlas >/dev/null
out() { aws cloudformation describe-stacks --stack-name "$STACK" --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text; }
SUBNET=$(out SubnetId); SG=$(out SecurityGroupId)

python3 -I - "$(out BasicRoleArn)" "$(out SecretsRoleArn)" "$AWS_REGION" "$OUT" "$LOGS" "$SECRET_ARN" "$PARAM_ARN" <<'PY'
import json, sys
basic, scoped, region, out, logs, secret, param = sys.argv[1:]
img = "public.ecr.aws/docker/library/python:3.13-alpine"
src = lambda f: open(f"app/{f}").read()
def td(family, role, code, env=None, **extra):
    c = {"name": "app", "image": img, "essential": True, "command": ["python", "-c", code],
         "environment": [{"name": k, "value": v} for k, v in (env or {}).items()],
         "logConfiguration": {"logDriver": "awslogs", "options": {
             "awslogs-group": logs, "awslogs-region": region, "awslogs-stream-prefix": family}}}
    c.update(extra)
    json.dump({"family": family, "requiresCompatibilities": ["FARGATE"], "networkMode": "awsvpc",
               "cpu": "256", "memory": "512", "executionRoleArn": role, "containerDefinitions": [c],
               "runtimePlatform": {"cpuArchitecture": "X86_64", "operatingSystemFamily": "LINUX"}},
              open(f"{out}/{family}.json", "w"))
secrets = [{"name": "DB_PASSWORD", "valueFrom": secret}, {"name": "API_URL", "valueFrom": param}]
td("atlas-sec-basic-role", basic, src("show-secrets.py"), secrets=secrets)
td("atlas-sec-scoped-role", scoped, src("show-secrets.py"), {"ROUNDS": "15", "EVERY": "10"}, secrets=secrets)
td("atlas-run-default", basic, src("whoami.py"))
td("atlas-run-uid1000", basic, src("whoami.py"), user="1000:1000")
td("atlas-run-uid1000-readonly", basic, src("whoami.py"), user="1000:1000", readonlyRootFilesystem=True)
PY
for f in "${FAMILIES[@]}"; do aws ecs register-task-definition --cli-input-json "file://$OUT/$f.json" >/dev/null; done
run() { aws ecs run-task --cluster "$CLUSTER" --launch-type FARGATE --task-definition "$1" \
  --network-configuration "awsvpcConfiguration={subnets=[$SUBNET],securityGroups=[$SG],assignPublicIp=ENABLED}" \
  --tags key=project,value=container-atlas --query 'tasks[0].taskArn' --output text; }

echo "== the task definition holds references, not values"
aws ecs describe-task-definition --task-definition atlas-sec-scoped-role --query 'taskDefinition.containerDefinitions[0].secrets' --output json \
  | sed -E 's/[0-9]{12}/111122223333/g'

echo "== running tasks"
T_BASIC=$(run atlas-sec-basic-role); T_SCOPED=$(run atlas-sec-scoped-role)
T_DEF=$(run atlas-run-default); T_UID=$(run atlas-run-uid1000); T_RO=$(run atlas-run-uid1000-readonly)
aws ecs wait tasks-running --cluster "$CLUSTER" --tasks "$T_SCOPED"
sleep 30
echo "== changing the secret while the scoped task is running"
aws secretsmanager put-secret-value --secret-id "$SECRET" --secret-string "$(openssl rand -hex 16)" >/dev/null
sleep 20
T_NEW=$(run atlas-sec-scoped-role)
aws ecs wait tasks-stopped --cluster "$CLUSTER" --tasks "$T_BASIC" "$T_SCOPED" "$T_DEF" "$T_UID" "$T_RO" "$T_NEW"
aws ecs describe-tasks --cluster "$CLUSTER" --tasks "$T_BASIC" "$T_SCOPED" "$T_DEF" "$T_UID" "$T_RO" "$T_NEW" --output json > "$OUT/described.json"
sleep 15

echo "== results"
echo "-- task with the basic execution role:"
python3 -I -c "
import json,sys
t=[x for x in json.load(open('$OUT/described.json'))['tasks'] if x['taskArn'].endswith('${T_BASIC##*/}')][0]
print('stopCode:', t.get('stopCode')); print('stoppedReason:', t.get('stoppedReason'))" | sed -E 's/[0-9]{12}/111122223333/g'
logs() { aws logs get-log-events --log-group-name "$LOGS" --log-stream-name "$1/app/${2##*/}" --query 'events[].message' --output text 2>/dev/null | tr '\t' '\n'; }
echo "-- task with the scoped role, started before the change (one line every 10 s):"; logs atlas-sec-scoped-role "$T_SCOPED"
echo "-- a new task, started after the change:"; logs atlas-sec-scoped-role "$T_NEW" | head -2
echo "-- does any secret value appear in DescribeTasks? $(grep -c "$V1" "$OUT/described.json" || true) match(es) of the first value"
echo "-- default user:";        logs atlas-run-default "$T_DEF"
echo "-- user 1000:1000:";      logs atlas-run-uid1000 "$T_UID"
echo "-- user 1000:1000, read-only root filesystem:"; logs atlas-run-uid1000-readonly "$T_RO"
