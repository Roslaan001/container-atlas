#!/usr/bin/env bash
# Maintainer script: runs the whole lab non-interactively in AWS, including cleanup. Mirrors the
# commands on the lab page. Needs Podman and AWS CLI 2.36.47 or later.
# About 1 hour of work, then up to 4 hours waiting for Elastic Beanstalk to delete its EKS cluster
# (set NO_WAIT=1 to stop after phase 1 of cleanup and run ./cleanup.sh later).
# START_AT=<step> resumes a failed run at that step (4 or later) without recreating the environment.
set -euo pipefail
cd "$(dirname "$0")"; . ./common.sh; need_cli
trap './cleanup.sh; ./verify-cleanup.sh' EXIT
t0=$(date +%s); el() { echo "[$(( $(date +%s) - t0 ))s] $*"; }
START_AT=${START_AT:-1}; [ "$START_AT" -le 3 ] && : > "$STATE"
W=$(mktemp -d)   # scratch files for this run

if [ "$START_AT" -le 3 ]; then
el "step 1: stack (VPC, ECR repository, IAM roles)"
aws cloudformation deploy --stack-name $STACK --template-file stack.yaml --capabilities CAPABILITY_NAMED_IAM \
  --no-fail-on-empty-changeset --tags project=container-atlas lab=beanstalk-cluster-first-environment >/dev/null
fi
REPO=$(out RepositoryUri); SUBNETS=$(out Subnets)
if [ "$START_AT" -le 3 ]; then

el "step 2: build and push three images"
aws ecr get-login-password | podman login --username AWS --password-stdin "${REPO%%/*}" >/dev/null
declare -A IMG
for v in v1 v2 v3; do
  wrong=0; [ $v = v3 ] && wrong=1
  # --no-cache: in testing, Podman reused the v1 build for v2 and v3 when only the build args changed.
  podman build -q --no-cache --platform linux/amd64 --build-arg APP_VERSION=$v --build-arg WRONG_PORT=$wrong -t "$REPO:$v" app >/dev/null
  podman push -q "$REPO:$v" >/dev/null
  IMG[$v]="$REPO@$(aws ecr describe-images --repository-name atlas-lab-ebc --image-ids imageTag=$v --query 'imageDetails[0].imageDigest' --output text)"
  el "   $v: ${IMG[$v]}"
done

el "step 3: application, version v1, environment"
aws elasticbeanstalk create-application --application-name $APP \
  --tags Key=project,Value=container-atlas Key=lab,Value=beanstalk-cluster-first-environment >/dev/null
for v in v1 v2 v3; do
  aws elasticbeanstalk create-application-version --application-name $APP --version-label $v \
    --image-configuration "Source={Uri=${IMG[$v]}}" >/dev/null
done
cat > $W/options.json <<JSON
[
  {"Namespace": "aws:elasticbeanstalk:eks", "OptionName": "cluster-role", "Value": "$(out ClusterRoleArn)"},
  {"Namespace": "aws:elasticbeanstalk:eks", "OptionName": "node-role", "Value": "$(out NodeRoleArn)"},
  {"Namespace": "aws:elasticbeanstalk:eks:environment", "OptionName": "observability-role", "Value": "$(out ObservabilityRoleArn)"},
  {"Namespace": "aws:elasticbeanstalk:eks:environment", "OptionName": "subnets", "Value": "$SUBNETS"},
  {"Namespace": "aws:elasticbeanstalk:eks:environment:autoscaling", "OptionName": "min-replica", "Value": "2"},
  {"Namespace": "aws:elasticbeanstalk:eks:environment:autoscaling", "OptionName": "max-replica", "Value": "2"}
]
JSON
aws elasticbeanstalk create-environment --application-name $APP --environment-name $ENV_NAME \
  --tier Name=Cluster,Type=EKS --version-label v1 --option-settings file://$W/options.json \
  --tags Key=project,Value=container-atlas Key=lab,Value=beanstalk-cluster-first-environment \
  --query '[EnvironmentId,Status,Tier.Name]' --output text
ENV_ID=$(aws elasticbeanstalk describe-environments --environment-names $ENV_NAME --query 'Environments[0].EnvironmentId' --output text)
echo "ENV_ID=$ENV_ID" >> "$STATE"
./wait-env.sh Ready 3600
fi
. "$STATE"
# A resumed run (START_AT) may not have recorded the environment ID; look it up.
if [ -z "${ENV_ID:-}" ]; then
  ENV_ID=$(aws elasticbeanstalk describe-environments --environment-names $ENV_NAME --query 'Environments[0].EnvironmentId' --output text)
  echo "ENV_ID=$ENV_ID" >> "$STATE"
fi
CNAME=$(aws elasticbeanstalk describe-environments --environment-names $ENV_NAME --query 'Environments[0].CNAME' --output text)
URL="https://$CNAME/"
el "environment ready at $URL"

el "step 4: what Beanstalk created"
VPC=$(aws ec2 describe-vpcs --filters Name=tag:lab,Values=beanstalk-cluster-first-environment --query 'Vpcs[0].VpcId' --output text)
for c in $(aws eks list-clusters --query 'clusters[?starts_with(@,`beanstalk-cluster-`)]' --output text); do
  if [ "$(aws eks describe-cluster --name "$c" --query cluster.resourcesVpcConfig.vpcId --output text)" = "$VPC" ]; then
    echo "CLUSTER=$c" >> "$STATE"
    aws eks describe-cluster --name "$c" --query 'cluster.[name,version,status,createdAt,computeConfig.enabled,computeConfig.nodePools]' --output text
    aws cloudformation describe-stacks --stack-name "$c" --query 'Stacks[0].[StackName,StackStatus,CreationTime]' --output text || true
  fi
done
aws ec2 describe-instances --include-managed-resources --filters Name=vpc-id,Values=$VPC Name=instance-state-name,Values=running \
  --query 'Reservations[].Instances[].[InstanceId,InstanceType,Placement.AvailabilityZone,LaunchTime]' --output text
aws elbv2 describe-load-balancers --query "LoadBalancers[?VpcId=='$VPC'].[LoadBalancerName,Type,Scheme,DNSName]" --output text
aws acm list-certificates --query "CertificateSummaryList[?contains(DomainName,'$ENV_NAME')].[DomainName,Status]" --output text
aws elasticbeanstalk describe-environment-resources --environment-name $ENV_NAME --output json | head -40

el "step 5: call it, health, logs"
for i in 1 2 3 4; do curl -s -m 10 -w '  HTTP %{http_code}\n' "$URL"; done
curl -s -o /dev/null -m 10 -w 'plain HTTP on port 80: %{http_code}\n' "http://$CNAME/" || echo "plain HTTP on port 80: no answer"
aws elasticbeanstalk describe-environment-health --environment-name $ENV_NAME --attribute-names All --output json | head -40
sleep 60
for g in /aws/elasticbeanstalk/application/logs /aws/elasticbeanstalk/infrastructure/logs; do
  aws logs describe-log-streams --log-group-name $g --query "logStreams[?contains(logStreamName,'$ENV_NAME')].logStreamName" --output text | tr '\t' '\n' | head -5
done
s=$(aws logs describe-log-streams --log-group-name /aws/elasticbeanstalk/application/logs --query "logStreams[?contains(logStreamName,'$ENV_NAME')].logStreamName | [0]" --output text)
[ "$s" != None ] && aws logs get-log-events --log-group-name /aws/elasticbeanstalk/application/logs --log-stream-name "$s" --limit 5 --query 'events[].message' --output text | tr '\t' '\n'

el "step 6: deploy v2 while requesting the app every 2 seconds"
./probe.sh "$URL" 600 > $W/probe-v2.txt &
P=$!
aws elasticbeanstalk update-environment --environment-name $ENV_NAME --version-label v2 --query '[VersionLabel,Status]' --output text
sleep 20; ./wait-env.sh Ready 1800
sleep 60; kill $P 2>/dev/null || true; wait $P 2>/dev/null || true
cat $W/probe-v2.txt

el "step 7: deploy v3, a release that listens on the wrong port (probes are off by default)"
./probe.sh "$URL" 900 > $W/probe-v3.txt &
P=$!
aws elasticbeanstalk update-environment --environment-name $ENV_NAME --version-label v3 --query '[VersionLabel,Status]' --output text
sleep 20; ./wait-env.sh Ready 1800 || true
sleep 120; kill $P 2>/dev/null || true; wait $P 2>/dev/null || true
cat $W/probe-v3.txt
aws elasticbeanstalk describe-environments --environment-names $ENV_NAME --query 'Environments[0].[VersionLabel,Status,Health,HealthStatus]' --output text
aws elasticbeanstalk describe-environment-health --environment-name $ENV_NAME --attribute-names All --output json | head -30

el "step 8: recover: redeploy v2 with a readiness probe turned on"
./probe.sh "$URL" 900 > $W/probe-fix.txt &
P=$!
aws elasticbeanstalk update-environment --environment-name $ENV_NAME --version-label v2 --option-settings \
  Namespace=aws:elasticbeanstalk:eks:environment:readiness-probe,OptionName=enabled,Value=true \
  Namespace=aws:elasticbeanstalk:eks:environment:readiness-probe,OptionName=period-seconds,Value=5 \
  --query '[VersionLabel,Status]' --output text ||
  { el "   the readiness-probe options were rejected; redeploying v2 without them";
    aws elasticbeanstalk update-environment --environment-name $ENV_NAME --version-label v2 --query '[VersionLabel,Status]' --output text; }
sleep 20; ./wait-env.sh Ready 1800
sleep 60; kill $P 2>/dev/null || true; wait $P 2>/dev/null || true
cat $W/probe-fix.txt

el "step 9: deploy v3 again, now with the readiness probe on"
./probe.sh "$URL" 900 > $W/probe-v3b.txt &
P=$!
aws elasticbeanstalk update-environment --environment-name $ENV_NAME --version-label v3 --query '[VersionLabel,Status]' --output text
sleep 20; ./wait-env.sh Ready 1800 || true
sleep 120; kill $P 2>/dev/null || true; wait $P 2>/dev/null || true
cat $W/probe-v3b.txt
aws elasticbeanstalk describe-environments --environment-names $ENV_NAME --query 'Environments[0].[VersionLabel,Status,Health,HealthStatus]' --output text
aws elasticbeanstalk describe-events --environment-name $ENV_NAME --max-items 15 --query 'Events[].[EventDate,Severity,Message]' --output text
aws s3 ls "s3://elasticbeanstalk-$AWS_REGION-$(aws sts get-caller-identity --query Account --output text)/resources/environments/logs/deployments/$ENV_ID/"

el "step 10: cleanup (runs from the EXIT trap); terminate time and cluster deletion are recorded there"
