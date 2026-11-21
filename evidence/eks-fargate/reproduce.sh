#!/usr/bin/env bash
# Two EKS measurements on one cluster:
#   1. EKS on Fargate: how a pod's requests become the size Fargate bills. AWS documents that Fargate adds 256 MB
#      to each pod's memory request and rounds up to a Fargate size; each pod's CapacityProvisioned annotation shows
#      the size it got.
#   2. Probes, second run: the five probe Deployments from ../eks/manifests-round2.yaml on EKS Auto Mode, observed
#      for the same five minutes as the first run on 2026-11-19.
#
# COST: about US$0.40. An EKS cluster (US$0.10/h) and a NAT gateway (US$0.045/h) for about 50 minutes, a small Auto
# Mode node, and Fargate pods for a few minutes, the largest 8 vCPU / 32 GB for about two minutes. Everything is
# deleted at the end, including on failure, and checked afterwards.
# Needs: AWS CLI v2, kubectl, python3 with PyYAML. Uses AWS_REGION (default eu-west-2). Run alone (EC2 vCPU quota).
set -uo pipefail
cd "$(dirname "$0")"
export AWS_REGION=${AWS_REGION:-eu-west-2}
STACK=atlas-eks-fargate; CLUSTER=atlas-eks-fargate; PROFILE=sizes
KUBECONFIG=$(mktemp); export KUBECONFIG
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
exec > >(sed -u "s/$ACCOUNT/111122223333/g") 2>&1
t0=$(date +%s); el() { echo; echo "[$(date -u +%T) +$(( ($(date +%s) - t0) / 60 ))m] $*"; }
out() { aws cloudformation describe-stacks --stack-name $STACK --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text; }

cleanup() {
  el "cleanup"
  if aws eks describe-cluster --name $CLUSTER >/dev/null 2>&1; then
    aws eks update-kubeconfig --name $CLUSTER >/dev/null 2>&1
    kubectl delete namespace fargate-sizes evidence2 --ignore-not-found --wait=true --timeout=5m >/dev/null 2>&1
    if aws eks describe-fargate-profile --cluster-name $CLUSTER --fargate-profile-name $PROFILE >/dev/null 2>&1; then
      aws eks delete-fargate-profile --cluster-name $CLUSTER --fargate-profile-name $PROFILE >/dev/null
      aws eks wait fargate-profile-deleted --cluster-name $CLUSTER --fargate-profile-name $PROFILE && echo "deleted Fargate profile"
    fi
  fi
  aws cloudformation delete-stack --stack-name $STACK
  aws cloudformation wait stack-delete-complete --stack-name $STACK && echo "stack $STACK deleted" || echo "STACK DELETE FAILED: check the stack's events"
  echo "-- left behind (each should be empty)"
  echo "cluster: $(aws eks describe-cluster --name $CLUSTER --query cluster.status --output text 2>/dev/null)"
  echo "instances: $(aws ec2 describe-instances --include-managed-resources --filters Name=tag:eks:eks-cluster-name,Values=$CLUSTER Name=instance-state-name,Values=pending,running,stopping,stopped --query 'Reservations[].Instances[].InstanceId' --output text)"
  echo "NAT gateways: $(aws ec2 describe-nat-gateways --filter Name=tag:lab,Values=eks-fargate Name=state,Values=pending,available,deleting --query 'NatGateways[].NatGatewayId' --output text)"
  echo "VPC: $(aws ec2 describe-vpcs --filters Name=tag:lab,Values=eks-fargate --query 'Vpcs[].VpcId' --output text)"
}
trap cleanup EXIT

el "$AWS_REGION, $(aws --version 2>&1 | cut -d' ' -f1)"
el "creating the stack: VPC with private subnets and a NAT gateway, Auto Mode cluster (about 13 minutes)"
aws cloudformation deploy --stack-name $STACK --template-file stack.yaml --capabilities CAPABILITY_IAM \
  --tags project=container-atlas lab=eks-fargate >/dev/null || { echo "stack failed"; exit 1; }
aws eks update-kubeconfig --name $CLUSTER >/dev/null
aws eks describe-cluster --name $CLUSTER --query 'cluster.{version:version,platform:platformVersion}' --output text

el "test 1: Fargate profile for namespace fargate-sizes, in the private subnets"
aws eks create-fargate-profile --cluster-name $CLUSTER --fargate-profile-name $PROFILE \
  --pod-execution-role-arn "$(out PodExecutionRoleArn)" --subnets "$(out PrivateSubnetA)" "$(out PrivateSubnetB)" \
  --selectors namespace=fargate-sizes --query 'fargateProfile.status' --output text
aws eks wait fargate-profile-active --cluster-name $CLUSTER --fargate-profile-name $PROFILE && echo "profile ACTIVE"
kubectl create namespace fargate-sizes >/dev/null
# name cpu-request memory-request ("-" = no request)
CASES="none - -
c250m-m256mi 250m 256Mi
c250m-m512mi 250m 512Mi
c250m-m1792mi 250m 1792Mi
c500m-m1gi 500m 1Gi
c1-m1792mi 1 1792Mi
c1-m2gi 1 2Gi
c4-m30gi 4 30Gi"
while read -r name cpu mem; do
  if [ "$cpu" = - ]; then res='{}'; else res="{\"requests\":{\"cpu\":\"$cpu\",\"memory\":\"$mem\"}}"; fi
  kubectl apply -f - >/dev/null <<YAML
apiVersion: v1
kind: Pod
metadata: { name: $name, namespace: fargate-sizes }
spec:
  containers:
    - name: app
      image: public.ecr.aws/docker/library/busybox:stable
      command: [sleep, "3600"]
      resources: $res
YAML
done <<< "$CASES"
kubectl wait --for=condition=Ready pod --all -n fargate-sizes --timeout=10m >/dev/null && echo "all Fargate pods Ready" || echo "NOT all Fargate pods Ready after 10 minutes"
printf '%-14s %-8s %-8s %-28s %s\n' POD CPU_REQ MEM_REQ CAPACITY_PROVISIONED NODE
while read -r name cpu mem; do
  printf '%-14s %-8s %-8s %-28s %s\n' "$name" "$cpu" "$mem" \
    "$(kubectl get pod "$name" -n fargate-sizes -o jsonpath='{.metadata.annotations.CapacityProvisioned}' 2>&1)" \
    "$(kubectl get pod "$name" -n fargate-sizes -o jsonpath='{.spec.nodeName}' 2>&1)"
done <<< "$CASES"
kubectl get events -n fargate-sizes --field-selector type=Warning 2>/dev/null | tail -5 | cut -c1-220
kubectl delete namespace fargate-sizes --wait=false >/dev/null

el "test 2: the five probe Deployments from ../eks/manifests-round2.yaml, on Auto Mode, for five minutes"
python3 -I - ../eks/manifests-round2.yaml <<'PY' | kubectl apply -f -
import sys, yaml
docs = [d for d in yaml.safe_load_all(open(sys.argv[1])) if d]
keep = [d for d in docs if d["kind"] == "Namespace" or (d["kind"] == "Deployment" and d["metadata"]["name"].startswith("probe-"))]
print(yaml.safe_dump_all(keep))
PY
sleep 330
kubectl get pods -n evidence2 -o custom-columns=POD:.metadata.name,READY:.status.containerStatuses[0].ready,RESTARTS:.status.containerStatuses[0].restartCount,LAST_EXIT:.status.containerStatuses[0].lastState.terminated.exitCode,STARTED:.status.startTime
kubectl get events -n evidence2 --field-selector reason=Unhealthy 2>/dev/null | awk '{print $4, $5, $6, $7, $8, $9, $10, $11, $12}' | sort | uniq -c | sort -rn | head -8 | cut -c1-200
el "done; cleanup runs on exit"
