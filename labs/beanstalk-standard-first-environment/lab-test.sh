#!/usr/bin/env bash
# Maintainer script: runs the whole lab non-interactively in AWS, including cleanup. Mirrors the commands on
# the lab page. Needs Podman and the AWS CLI v2. About 75 minutes.
set -euo pipefail
cd "$(dirname "$0")"; . ./common.sh
trap './cleanup.sh; ./verify-cleanup.sh' EXIT
t0=$(date +%s); el() { echo "[$(( $(date +%s) - t0 ))s] $*"; }
: > "$STATE"
W=$(mktemp -d)   # scratch files for this run

el "step 1: stack (VPC, ECR repository, bundle bucket, IAM roles)"
aws cloudformation deploy --stack-name $STACK --template-file stack.yaml --capabilities CAPABILITY_NAMED_IAM \
  --no-fail-on-empty-changeset --tags project=container-atlas lab=beanstalk-standard-first-environment >/dev/null
REPO=$(out RepositoryUri); BUCKET=$(out Bucket); SUBNETS=$(out Subnets); VPC=$(out VpcId)

el "step 2: build and push three images"
aws ecr get-login-password | podman login --username AWS --password-stdin "${REPO%%/*}" >/dev/null
declare -A IMG
for v in v1 v2 v3; do
  wrong=0; [ $v = v3 ] && wrong=1
  # --no-cache: Podman can reuse an earlier build when only the build args change.
  podman build -q --no-cache --platform linux/amd64 --build-arg APP_VERSION=$v --build-arg WRONG_PORT=$wrong -t "$REPO:$v" app >/dev/null
  podman push -q "$REPO:$v" >/dev/null
  IMG[$v]="$REPO@$(aws ecr describe-images --repository-name atlas-lab-ebs --image-ids imageTag=$v --query 'imageDetails[0].imageDigest' --output text)"
  el "   $v: ${IMG[$v]}"
done

el "step 3: source bundles, application, versions, environment"
aws elasticbeanstalk create-application --application-name $APP \
  --tags Key=project,Value=container-atlas Key=lab,Value=beanstalk-standard-first-environment >/dev/null
for v in v1 v2 v3; do
  mkdir -p "$W/$v"
  cat > "$W/$v/Dockerrun.aws.json" <<JSON
{
  "AWSEBDockerrunVersion": "1",
  "Image": { "Name": "${IMG[$v]}", "Update": "false" },
  "Ports": [ { "ContainerPort": 8080, "HostPort": 80 } ]
}
JSON
  (cd "$W/$v" && zip -q bundle.zip Dockerrun.aws.json)
  aws s3 cp --only-show-errors "$W/$v/bundle.zip" "s3://$BUCKET/$v.zip"
  aws elasticbeanstalk create-application-version --application-name $APP --version-label $v \
    --source-bundle S3Bucket=$BUCKET,S3Key=$v.zip >/dev/null
done
cat "$W/v1/Dockerrun.aws.json"
STACK_NAME=$(aws elasticbeanstalk list-available-solution-stacks \
  --query 'SolutionStacks[?starts_with(@, `64bit Amazon Linux 2023`) && ends_with(@, `running Docker`)] | [0]' --output text)
el "   platform: $STACK_NAME"
cat > "$W/options.json" <<JSON
[
  {"Namespace": "aws:elasticbeanstalk:environment", "OptionName": "EnvironmentType", "Value": "LoadBalanced"},
  {"Namespace": "aws:elasticbeanstalk:environment", "OptionName": "LoadBalancerType", "Value": "application"},
  {"Namespace": "aws:elasticbeanstalk:environment", "OptionName": "ServiceRole", "Value": "$(out ServiceRoleArn)"},
  {"Namespace": "aws:autoscaling:launchconfiguration", "OptionName": "IamInstanceProfile", "Value": "$(out InstanceProfile)"},
  {"Namespace": "aws:autoscaling:launchconfiguration", "OptionName": "DisableIMDSv1", "Value": "true"},
  {"Namespace": "aws:ec2:instances", "OptionName": "InstanceTypes", "Value": "t3.micro"},
  {"Namespace": "aws:autoscaling:asg", "OptionName": "MinSize", "Value": "2"},
  {"Namespace": "aws:autoscaling:asg", "OptionName": "MaxSize", "Value": "2"},
  {"Namespace": "aws:ec2:vpc", "OptionName": "VPCId", "Value": "$VPC"},
  {"Namespace": "aws:ec2:vpc", "OptionName": "Subnets", "Value": "$SUBNETS"},
  {"Namespace": "aws:ec2:vpc", "OptionName": "ELBSubnets", "Value": "$SUBNETS"},
  {"Namespace": "aws:ec2:vpc", "OptionName": "AssociatePublicIpAddress", "Value": "true"},
  {"Namespace": "aws:elasticbeanstalk:healthreporting:system", "OptionName": "SystemType", "Value": "enhanced"},
  {"Namespace": "aws:elasticbeanstalk:application:environment", "OptionName": "PORT", "Value": "8080"}
]
JSON
aws elasticbeanstalk create-environment --application-name $APP --environment-name $ENV_NAME \
  --solution-stack-name "$STACK_NAME" --version-label v1 --option-settings "file://$W/options.json" \
  --tags Key=project,Value=container-atlas Key=lab,Value=beanstalk-standard-first-environment \
  --query '[EnvironmentId,Status,Tier.Name]' --output text
ENV_ID=$(aws elasticbeanstalk describe-environments --environment-names $ENV_NAME --query 'Environments[0].EnvironmentId' --output text)
echo "ENV_ID=$ENV_ID" >> "$STATE"
./wait-env.sh Ready 3600
CNAME=$(aws elasticbeanstalk describe-environments --environment-names $ENV_NAME --query 'Environments[0].CNAME' --output text)
el "environment ready at http://$CNAME/"

el "step 4: what Elastic Beanstalk created"
aws elasticbeanstalk describe-environment-resources --environment-name $ENV_NAME \
  --query 'EnvironmentResources.{Instances:Instances[].Id,ASG:AutoScalingGroups[].Name,LaunchTemplates:LaunchTemplates[].Id,LaunchConfigurations:LaunchConfigurations[].Name,LoadBalancers:LoadBalancers[].Name,Triggers:Triggers[].Name,Queues:Queues[].Name}' --output json
aws cloudformation describe-stacks --stack-name "awseb-$ENV_ID-stack" --query 'Stacks[0].[StackName,StackStatus,CreationTime]' --output text
aws cloudformation list-stack-resources --stack-name "awseb-$ENV_ID-stack" --query 'StackResourceSummaries[].[ResourceType,LogicalResourceId]' --output text | sort
aws ec2 describe-instances --filters Name=vpc-id,Values=$VPC Name=instance-state-name,Values=running \
  --query 'Reservations[].Instances[].[InstanceId,InstanceType,Architecture,Placement.AvailabilityZone,LaunchTime,MetadataOptions.HttpTokens]' --output text

el "step 5: call it, health"
for i in 1 2 3 4; do curl -s -m 10 -w '  HTTP %{http_code}\n' "http://$CNAME/"; done
curl -s -o /dev/null -m 10 -w 'HTTPS on port 443: %{http_code}\n' "https://$CNAME/" || echo "HTTPS on port 443: no answer"
aws elasticbeanstalk describe-environment-health --environment-name $ENV_NAME --attribute-names All --output json | head -40
aws elasticbeanstalk describe-configuration-settings --application-name $APP --environment-name $ENV_NAME \
  --query "ConfigurationSettings[0].OptionSettings[?OptionName=='DeploymentPolicy' || OptionName=='HealthCheckPath' || OptionName=='BatchSize' || OptionName=='Timeout'].[Namespace,OptionName,Value]" --output text

el "step 6: deploy v2 (default policy) while requesting the app every 2 seconds"
./probe.sh "http://$CNAME/" 900 > "$W/probe-v2.txt" &
P=$!
aws elasticbeanstalk update-environment --environment-name $ENV_NAME --version-label v2 --query '[VersionLabel,Status]' --output text
sleep 20; ./wait-env.sh Ready 1800
sleep 60; kill $P 2>/dev/null || true; wait $P 2>/dev/null || true
cat "$W/probe-v2.txt"

el "step 7: deploy v3, a release that listens on the wrong port, with the same policy"
./probe.sh "http://$CNAME/" 900 > "$W/probe-v3.txt" &
P=$!
aws elasticbeanstalk update-environment --environment-name $ENV_NAME --version-label v3 --query '[VersionLabel,Status]' --output text
sleep 20; ./wait-env.sh Ready 1800 || true
sleep 180; kill $P 2>/dev/null || true; wait $P 2>/dev/null || true
cat "$W/probe-v3.txt"
aws elasticbeanstalk describe-environments --environment-names $ENV_NAME --query 'Environments[0].[VersionLabel,Status,Health,HealthStatus]' --output text
aws elasticbeanstalk describe-environment-health --environment-name $ENV_NAME --attribute-names All --output json | head -30

el "step 8: recover: deploy v2 and switch to the Immutable deployment policy"
./probe.sh "http://$CNAME/" 1500 > "$W/probe-fix.txt" &
P=$!
aws elasticbeanstalk update-environment --environment-name $ENV_NAME --version-label v2 --option-settings \
  Namespace=aws:elasticbeanstalk:command,OptionName=DeploymentPolicy,Value=Immutable \
  --query '[VersionLabel,Status]' --output text
sleep 20; ./wait-env.sh Ready 2400
sleep 60; kill $P 2>/dev/null || true; wait $P 2>/dev/null || true
cat "$W/probe-fix.txt"

el "step 9: deploy v3 again, now Immutable"
./probe.sh "http://$CNAME/" 1800 > "$W/probe-v3b.txt" &
P=$!
aws elasticbeanstalk update-environment --environment-name $ENV_NAME --version-label v3 --query '[VersionLabel,Status]' --output text
sleep 20; ./wait-env.sh Ready 2400 || true
sleep 60; kill $P 2>/dev/null || true; wait $P 2>/dev/null || true
cat "$W/probe-v3b.txt"
aws elasticbeanstalk describe-environments --environment-names $ENV_NAME --query 'Environments[0].[VersionLabel,Status,Health,HealthStatus]' --output text
aws elasticbeanstalk describe-events --environment-name $ENV_NAME --max-items 25 --query 'Events[].[EventDate,Severity,Message]' --output text

el "step 10: cleanup (runs from the EXIT trap)"
