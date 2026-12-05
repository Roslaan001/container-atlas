#!/usr/bin/env bash
# Cleanup for the "EKS Auto Mode: first deployment" lab. Safe to run more than once.
#
# Order matters. EKS Auto Mode creates the load balancer and the EC2 instances on your behalf,
# outside the CloudFormation stack. Delete the Kubernetes objects that own them first, wait until
# AWS has removed them, and only then delete the stack. Otherwise the load balancer and its
# network interfaces can keep the VPC from being deleted.
set -uo pipefail
export AWS_REGION=${AWS_REGION:-eu-west-2}
STACK=${STACK_NAME:-atlas-lab-eks}
CLUSTER=${CLUSTER_NAME:-atlas-lab-eks}
LAB_ID=${LAB_ID:-eks-auto-first-deployment}
VPC=$(aws ec2 describe-vpcs --filters "Name=tag:lab,Values=$LAB_ID" --query 'Vpcs[0].VpcId' --output text)

if aws eks describe-cluster --name "$CLUSTER" >/dev/null 2>&1; then
  KUBECONFIG=$(mktemp); export KUBECONFIG
  aws eks update-kubeconfig --name "$CLUSTER" --kubeconfig "$KUBECONFIG" >/dev/null
  echo "== deleting Ingresses and LoadBalancer Services (this removes the load balancers)"
  kubectl delete ingress --all --all-namespaces --wait=true --timeout=5m
  kubectl get svc -A -o jsonpath='{range .items[?(@.spec.type=="LoadBalancer")]}{.metadata.namespace}{" "}{.metadata.name}{"\n"}{end}' |
    while read -r ns name; do kubectl -n "$ns" delete svc "$name" --wait=true --timeout=5m; done
  echo "== deleting workloads"
  kubectl delete deployment/hello deployment/sizing service/hello --ignore-not-found
  kubectl delete namespace evidence --ignore-not-found --wait=true --timeout=5m
  kubectl delete nodepool arm64 --ignore-not-found
fi

if [ "$VPC" != "None" ]; then
  echo "== waiting for load balancers in the lab VPC to be deleted"
  for _ in $(seq 1 40); do
    n=$(aws elbv2 describe-load-balancers --query "length(LoadBalancers[?VpcId=='$VPC'])" --output text)
    [ "$n" = 0 ] && break
    echo "   $n load balancer(s) remaining"; sleep 15
  done
fi

echo "== deleting stack $STACK (cluster, roles, VPC). EKS terminates Auto Mode instances with the cluster."
aws cloudformation delete-stack --stack-name "$STACK"
if aws cloudformation wait stack-delete-complete --stack-name "$STACK"; then
  echo "   stack deleted"
else
  echo "   stack deletion failed. Open the stack's Events tab in the CloudFormation console:" >&2
  echo "   the first DELETE_FAILED event names the resource that blocked it. Fix it, then run this script again." >&2
  exit 1
fi
echo "Now run ./verify-cleanup.sh"
