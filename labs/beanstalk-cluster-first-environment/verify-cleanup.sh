#!/usr/bin/env bash
# Read-only check that nothing from the lab is left. Exits 1 if anything remains.
set -uo pipefail
cd "$(dirname "$0")"; . ./common.sh
[ -f "$STATE" ] && . "$STATE"
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
left=0
check() { if [ -n "$2" ] && [ "$2" != "None" ]; then echo "LEFT: $1: $2"; left=1; else echo "ok:   $1"; fi; }
VPC=$(aws ec2 describe-vpcs --filters Name=tag:lab,Values=beanstalk-cluster-first-environment --query 'Vpcs[].VpcId' --output text)
check "Beanstalk environment" "$(aws elasticbeanstalk describe-environments --environment-names $ENV_NAME --query "Environments[?Status!='Terminated'].Status" --output text 2>/dev/null)"
check "Beanstalk application" "$(aws elasticbeanstalk describe-applications --application-names $APP --query 'Applications[].ApplicationName' --output text 2>/dev/null)"
check "Beanstalk's EKS cluster (from the state file)" "$( [ -n "${CLUSTER:-}" ] && aws eks describe-cluster --name "$CLUSTER" --query cluster.status --output text 2>/dev/null)"
check "Beanstalk's cluster stack (from the state file)" "$( [ -n "${CLUSTER:-}" ] && aws cloudformation describe-stacks --stack-name "$CLUSTER" --query 'Stacks[0].StackStatus' --output text 2>/dev/null)"
# EKS Auto Mode instances, volumes and network interfaces are hidden from EC2 describe calls unless
# --include-managed-resources is passed.
if [ -n "$VPC" ]; then
  check "EC2 instances in the lab VPC" "$(aws ec2 describe-instances --include-managed-resources --filters Name=vpc-id,Values=$VPC Name=instance-state-name,Values=pending,running,stopping,stopped --query 'Reservations[].Instances[].InstanceId' --output text)"
  check "load balancers in the lab VPC" "$(aws elbv2 describe-load-balancers --query "LoadBalancers[?VpcId=='$VPC'].LoadBalancerName" --output text)"
  check "network interfaces in the lab VPC" "$(aws ec2 describe-network-interfaces --include-managed-resources --filters Name=vpc-id,Values=$VPC --query 'NetworkInterfaces[].NetworkInterfaceId' --output text)"
fi
check "ACM certificates for the environment" "$(aws acm list-certificates --query "CertificateSummaryList[?contains(DomainName,'$ENV_NAME')].DomainName" --output text)"
check "CloudFormation stack $STACK" "$(aws cloudformation describe-stacks --stack-name $STACK --query 'Stacks[0].StackStatus' --output text 2>/dev/null)"
check "ECR repository" "$(aws ecr describe-repositories --repository-names atlas-lab-ebc --query 'repositories[].repositoryName' --output text 2>/dev/null)"
check "IAM roles" "$(aws iam list-roles --query "Roles[?starts_with(RoleName,'atlas-lab-ebc-')].RoleName" --output text)"
check "lab VPC" "$VPC"
streams=""
for g in /aws/elasticbeanstalk/application/logs /aws/elasticbeanstalk/application/metrics /aws/elasticbeanstalk/infrastructure/logs /aws/elasticbeanstalk/infrastructure/metrics; do
  streams+=$(aws logs describe-log-streams --log-group-name $g --query "logStreams[?contains(logStreamName,'$ENV_NAME')${ENV_ID:+ || contains(logStreamName,'$ENV_ID')}].logStreamName" --output text 2>/dev/null)
done
check "the lab's log streams" "$streams"
check "deployment logs in the Beanstalk bucket" "$( [ -n "${ENV_ID:-}" ] && aws s3 ls "s3://elasticbeanstalk-$AWS_REGION-$ACCOUNT/resources/environments/logs/deployments/$ENV_ID/" 2>/dev/null | head -1)"
if [ "$left" = 0 ]; then echo "Everything from the lab is gone."; else echo "Some resources remain. Run ./cleanup.sh again, or see the lab's manual cleanup section." >&2; fi
exit "$left"
