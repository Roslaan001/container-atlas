#!/usr/bin/env bash
# Read-only check that nothing from the lab is left. Exits 1 if anything remains.
set -uo pipefail
cd "$(dirname "$0")"; . ./common.sh
[ -f "$STATE" ] && . "$STATE"
left=0
check() { if [ -n "$2" ] && [ "$2" != "None" ]; then echo "LEFT: $1: $2"; left=1; else echo "ok:   $1"; fi; }
VPC=$(aws ec2 describe-vpcs --filters Name=tag:lab,Values=beanstalk-standard-first-environment --query 'Vpcs[].VpcId' --output text)
check "Beanstalk environment" "$(aws elasticbeanstalk describe-environments --environment-names $ENV_NAME --query "Environments[?Status!='Terminated'].Status" --output text 2>/dev/null)"
check "Beanstalk application" "$(aws elasticbeanstalk describe-applications --application-names $APP --query 'Applications[].ApplicationName' --output text 2>/dev/null)"
check "Beanstalk's environment stack" "$( [ -n "${ENV_ID:-}" ] && aws cloudformation describe-stacks --stack-name "awseb-$ENV_ID-stack" --query 'Stacks[0].StackStatus' --output text 2>/dev/null)"
check "Auto Scaling groups" "$(aws autoscaling describe-auto-scaling-groups --query "AutoScalingGroups[?Tags[?Key=='elasticbeanstalk:environment-name' && Value=='$ENV_NAME']].AutoScalingGroupName" --output text)"
if [ -n "$VPC" ]; then
  check "EC2 instances in the lab VPC" "$(aws ec2 describe-instances --filters Name=vpc-id,Values=$VPC Name=instance-state-name,Values=pending,running,stopping,stopped --query 'Reservations[].Instances[].InstanceId' --output text)"
  check "load balancers in the lab VPC" "$(aws elbv2 describe-load-balancers --query "LoadBalancers[?VpcId=='$VPC'].LoadBalancerName" --output text)"
fi
check "CloudFormation stack $STACK" "$(aws cloudformation describe-stacks --stack-name $STACK --query 'Stacks[0].StackStatus' --output text 2>/dev/null)"
check "ECR repository" "$(aws ecr describe-repositories --repository-names atlas-lab-ebs --query 'repositories[].repositoryName' --output text 2>/dev/null)"
check "IAM roles" "$(aws iam list-roles --query "Roles[?starts_with(RoleName,'atlas-lab-ebs-')].RoleName" --output text)"
check "instance profile" "$(aws iam list-instance-profiles --query "InstanceProfiles[?InstanceProfileName=='atlas-lab-ebs-instance'].InstanceProfileName" --output text)"
check "lab VPC" "$VPC"
if [ "$left" = 0 ]; then echo "Everything from the lab is gone."; else echo "Some resources remain. Run ./cleanup.sh again." >&2; fi
exit "$left"
