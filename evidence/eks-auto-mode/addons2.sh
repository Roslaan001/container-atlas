#!/usr/bin/env bash
# Follow-up to reproduce.sh: installs the vpc-cni and kube-proxy EKS add-ons on an Auto Mode cluster, one at a time,
# and after each checks that pod networking still works (a new pod reaches another pod through a Service), and what
# the add-on put into kube-system. Also records the node disk (the default NodeClass's ephemeralStorage and the EBS
# volumes really attached), which the cost estimator assumes is 80 GiB. Uses the same stack.yaml (cluster atlas-auto-evidence).
#
# COST: about US$0.30. The cluster (US$0.10/h) for about 45 minutes and one or two small nodes. Everything is deleted
# at the end, including on failure, and checked afterwards.
# Needs: AWS CLI v2, kubectl. Uses AWS_REGION (default eu-west-2). Run alone (EC2 vCPU quota).
set -uo pipefail
cd "$(dirname "$0")"
export AWS_REGION=${AWS_REGION:-eu-west-2}
STACK=atlas-auto-evidence; CLUSTER=atlas-auto-evidence
KUBECONFIG=$(mktemp); export KUBECONFIG
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
exec > >(sed -u "s/$ACCOUNT/111122223333/g") 2>&1
el() { echo; echo "[$(date -u +%T)] $*"; }
waitfor() { local end=$(( $(date +%s) + $1 )); shift; until "$@" >/dev/null 2>&1; do [ "$(date +%s)" -ge $end ] && return 1; sleep 15; done; }
cleanup() {
  el "cleanup"
  if aws eks describe-cluster --name $CLUSTER >/dev/null 2>&1; then
    aws eks update-kubeconfig --name $CLUSTER >/dev/null 2>&1
    kubectl delete namespace nettest --wait=false >/dev/null 2>&1
    for a in $(aws eks list-addons --cluster-name $CLUSTER --query 'addons[]' --output text 2>/dev/null); do
      aws eks delete-addon --cluster-name $CLUSTER --addon-name "$a" >/dev/null && echo "deleting add-on $a"
    done
    sleep 60
  fi
  aws cloudformation delete-stack --stack-name $STACK
  aws cloudformation wait stack-delete-complete --stack-name $STACK && echo "stack $STACK deleted" || echo "STACK DELETE FAILED: check the stack's events"
  echo "-- left behind (each should be empty)"
  echo "cluster: $(aws eks describe-cluster --name $CLUSTER --query cluster.status --output text 2>/dev/null)"
  echo "instances: $(aws ec2 describe-instances --include-managed-resources --filters Name=tag:eks:eks-cluster-name,Values=$CLUSTER Name=instance-state-name,Values=pending,running,stopping,stopped --query 'Reservations[].Instances[].InstanceId' --output text)"
  echo "VPC: $(aws ec2 describe-vpcs --filters Name=tag:lab,Values=eks-auto-mode --query 'Vpcs[].VpcId' --output text)"
}
trap cleanup EXIT

# nettest <label>: a server pod behind a Service, and a fresh client pod that fetches it by Service name
nettest() {
  kubectl delete namespace nettest --wait=true --timeout=3m >/dev/null 2>&1
  kubectl create namespace nettest >/dev/null
  kubectl -n nettest create deployment web --image=public.ecr.aws/docker/library/python:3.13-alpine -- python -m http.server 8080 >/dev/null
  kubectl -n nettest expose deployment web --port 80 --target-port 8080 >/dev/null
  waitfor 600 kubectl -n nettest rollout status deploy/web --timeout=5s || echo "  web never became ready"
  local out
  out=$(kubectl -n nettest run client --image=public.ecr.aws/docker/library/busybox:stable --restart=Never --rm -i --quiet \
    --command -- sh -c 'wget -q -T 5 -O - http://web.nettest.svc.cluster.local/ >/dev/null && echo "fetched OK" || echo "fetch FAILED"' 2>&1 | tail -1)
  echo "  $1: client pod -> Service -> pod: $out"
  echo "  pod IPs: $(kubectl -n nettest get pods -o jsonpath='{range .items[*]}{.metadata.name}={.status.podIP} {end}')"
}
addon() {  # addon <name>
  local v; v=$(aws eks describe-addon-versions --addon-name "$1" --kubernetes-version "$VER" --query 'addons[0].addonVersions[0].addonVersion' --output text)
  el "installing add-on $1 ($v)"
  aws eks create-addon --cluster-name $CLUSTER --addon-name "$1" --addon-version "$v" --query 'addon.status' --output text
  waitfor 600 sh -c "aws eks describe-addon --cluster-name $CLUSTER --addon-name $1 --query addon.status --output text | grep -q -E 'ACTIVE|DEGRADED|CREATE_FAILED'"
  sleep 60
  aws eks describe-addon --cluster-name $CLUSTER --addon-name "$1" --query 'addon.{status:status,issues:health.issues[0].message}' --output json
  echo "-- kube-system"; kubectl get deploy,daemonset -n kube-system --no-headers 2>&1
  kubectl get pods -n kube-system -o wide --no-headers 2>&1 | awk '{print "  " $1, $2, $3, $4}'
}

nodedisk() {  # what the cost estimator assumes: the default NodeClass's ephemeral storage, and the volumes really attached
  el "node disk: default NodeClass and the EBS volumes on the Auto Mode nodes"
  kubectl get nodeclass default -o jsonpath='{"ephemeralStorage: "}{.spec.ephemeralStorage}{"\n"}' 2>&1
  local ids; ids=$(aws ec2 describe-instances --include-managed-resources --filters Name=tag:eks:eks-cluster-name,Values=$CLUSTER \
    Name=instance-state-name,Values=running --query 'Reservations[].Instances[].InstanceId' --output text)
  for i in $ids; do
    echo "  $i $(aws ec2 describe-instances --include-managed-resources --instance-ids $i --query 'Reservations[0].Instances[0].InstanceType' --output text):"
    aws ec2 describe-volumes --include-managed-resources --filters Name=attachment.instance-id,Values=$i \
      --query 'Volumes[].[Attachments[0].Device,Size,VolumeType,Iops,Throughput]' --output text | awk '{print "    " $1, $2 " GiB", $3, "iops=" $4, "throughput=" $5}'
  done
}

el "$AWS_REGION, $(aws --version 2>&1 | cut -d' ' -f1)"
el "creating the stack (about 12 minutes)"
aws cloudformation deploy --stack-name $STACK --template-file stack.yaml --capabilities CAPABILITY_IAM --tags project=container-atlas lab=eks-auto-mode >/dev/null || { echo "stack failed"; exit 1; }
aws eks update-kubeconfig --name $CLUSTER >/dev/null
VER=$(aws eks describe-cluster --name $CLUSTER --query cluster.version --output text)
el "baseline: no add-ons"
echo "-- kube-system"; kubectl get deploy,daemonset -n kube-system --no-headers 2>&1
nettest "before any add-on"
nodedisk
addon vpc-cni
nettest "with vpc-cni installed"
addon kube-proxy
nettest "with vpc-cni and kube-proxy installed"
el "done; cleanup runs on exit"
