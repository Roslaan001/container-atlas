#!/usr/bin/env bash
# Read-only check that nothing from the lab is left. Exits 1 if anything remains.
set -uo pipefail
export AWS_REGION=${AWS_REGION:-eu-west-2}
STACK=${STACK_NAME:-atlas-lab-eks}
CLUSTER=${CLUSTER_NAME:-atlas-lab-eks}
LAB_ID=${LAB_ID:-eks-auto-first-deployment}
left=0
check() {
  if [ -n "$2" ] && [ "$2" != "None" ]; then echo "LEFT: $1: $2"; left=1; else echo "ok:   $1"; fi
}
check "CloudFormation stack" "$(aws cloudformation describe-stacks --stack-name "$STACK" --query 'Stacks[0].StackStatus' --output text 2>/dev/null)"
check "EKS cluster" "$(aws eks describe-cluster --name "$CLUSTER" --query 'cluster.status' --output text 2>/dev/null)"
# EKS Auto Mode instances, volumes and network interfaces are "managed resources" that EC2 hides
# from describe calls by default. Without --include-managed-resources this check would pass while
# an instance is still running.
check "EC2 instances from the cluster" "$(aws ec2 describe-instances --include-managed-resources --filters "Name=tag:eks:eks-cluster-name,Values=$CLUSTER" Name=instance-state-name,Values=pending,running,stopping,stopped --query 'Reservations[].Instances[].InstanceId' --output text)"
check "load balancers created by the cluster" "$(aws elbv2 describe-load-balancers --query "LoadBalancers[?starts_with(LoadBalancerName,'k8s-')].LoadBalancerName" --output text)"
check "lab VPC" "$(aws ec2 describe-vpcs --filters "Name=tag:lab,Values=$LAB_ID" --query 'Vpcs[].VpcId' --output text)"
check "EBS volumes from the cluster" "$(aws ec2 describe-volumes --include-managed-resources --filters "Name=tag:eks:eks-cluster-name,Values=$CLUSTER" --query 'Volumes[].VolumeId' --output text)"
check "network interfaces from the cluster" "$(aws ec2 describe-network-interfaces --include-managed-resources --filters "Name=tag:eks:eks-cluster-name,Values=$CLUSTER" --query 'NetworkInterfaces[].NetworkInterfaceId' --output text)"
if [ "$left" = 0 ]; then echo "Everything from the lab is gone."; else echo "Some resources remain. Run ./cleanup.sh again, or see the lab's manual cleanup section." >&2; fi
exit "$left"
