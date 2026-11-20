#!/usr/bin/env bash
# Measures an ECS service in private subnets behind a public load balancer: what the internet can reach, and what
# other tasks can reach depending on the api's security group rules.
#
# COST: about US$0.03. A NAT gateway (US$0.05/h) with its public IPv4 address, a load balancer, one api task and
# a few short client tasks, for about 15 minutes. Everything is deleted at the end, including on failure.
# Needs: AWS CLI v2, curl. Uses AWS_REGION (default eu-west-2).
set -euo pipefail
cd "$(dirname "$0")"
export AWS_REGION=${AWS_REGION:-eu-west-2}
STACK=atlas-ecs-exposure; CLUSTER=atlas-exposure; LOGS=/container-atlas/ecs-exposure
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
mask() { sed -E "s/$ACCOUNT/111122223333/g"; }
el() { echo "[$(date -u +%T)] $*"; }
ADDED_RULE=""
cleanup() {
  echo "== cleanup"
  [ -n "$ADDED_RULE" ] && aws ec2 revoke-security-group-ingress --group-id "$API_SG" --security-group-rule-ids "$ADDED_RULE" >/dev/null && echo "removed the added rule"
  aws ecs update-service --cluster $CLUSTER --service api --desired-count 0 >/dev/null 2>&1 || true
  aws cloudformation delete-stack --stack-name $STACK
  aws cloudformation wait stack-delete-complete --stack-name $STACK && echo "stack $STACK deleted"
}
trap cleanup EXIT

el "deploying $STACK (NAT gateway, load balancer, one api task in private subnets)"
aws cloudformation deploy --stack-name $STACK --template-file stack.yaml --capabilities CAPABILITY_IAM --tags project=container-atlas >/dev/null
out() { aws cloudformation describe-stacks --stack-name $STACK --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text; }
URL=$(out Url); A=$(out PrivateA); B=$(out PrivateB); API_SG=$(out ApiSg); CLIENT_SG=$(out ClientSg); OTHER_SG=$(out OtherSg)
aws ecs wait services-stable --cluster $CLUSTER --services api
el "stable"

el "1. from the internet (this machine) to the load balancer"
for i in 1 2 3; do curl -s -m 10 -w '   HTTP %{http_code}\n' "$URL" || echo "   no answer"; sleep 2; done

el "2. the api task's network interface"
T=$(aws ecs list-tasks --cluster $CLUSTER --service-name api --query 'taskArns[0]' --output text)
ENI=$(aws ecs describe-tasks --cluster $CLUSTER --tasks "$T" --query "tasks[0].attachments[0].details[?name=='networkInterfaceId'].value" --output text)
aws ec2 describe-network-interfaces --network-interface-ids "$ENI" \
  --query 'NetworkInterfaces[0].{PrivateIp:PrivateIpAddress,PublicIp:Association.PublicIp,Subnet:SubnetId,SecurityGroups:Groups[].GroupName}' --output json
API_IP=$(aws ec2 describe-network-interfaces --network-interface-ids "$ENI" --query 'NetworkInterfaces[0].PrivateIpAddress' --output text)
echo "   the api security group's inbound rules:"
aws ec2 describe-security-group-rules --filters Name=group-id,Values="$API_SG" \
  --query 'SecurityGroupRules[?!IsEgress].[IpProtocol,FromPort,ToPort,ReferencedGroupInfo.GroupId,CidrIpv4]' --output text | mask

client() {  # $1 = label, $2 = security group
  local t; t=$(aws ecs run-task --cluster $CLUSTER --launch-type FARGATE --task-definition atlas-exposure-client \
    --network-configuration "awsvpcConfiguration={subnets=[$A,$B],securityGroups=[$2],assignPublicIp=DISABLED}" \
    --overrides "{\"containerOverrides\":[{\"name\":\"client\",\"environment\":[{\"name\":\"TARGETS\",\"value\":\"http://$API_IP:8080/ $URL\"}]}]}" \
    --tags key=project,value=container-atlas --query 'tasks[0].taskArn' --output text)
  aws ecs wait tasks-stopped --cluster $CLUSTER --tasks "$t"; sleep 10
  el "$1"
  aws logs get-log-events --log-group-name $LOGS --log-stream-name "client/client/${t##*/}" --query 'events[].message' --output text | tr '\t' '\n' | sed 's/^/   /'
}
client "3. a task in the client security group, before any rule allows it" "$CLIENT_SG"

el "4. adding a rule to the api security group: TCP 8080 from the client security group"
ADDED_RULE=$(aws ec2 authorize-security-group-ingress --group-id "$API_SG" --ip-permissions \
  "IpProtocol=tcp,FromPort=8080,ToPort=8080,UserIdGroupPairs=[{GroupId=$CLIENT_SG,Description=client service}]" \
  --query 'SecurityGroupRules[0].SecurityGroupRuleId' --output text)
client "5. the client task again" "$CLIENT_SG"
client "6. a task in a different security group" "$OTHER_SG"
