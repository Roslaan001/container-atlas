#!/usr/bin/env bash
# Removes only the explicitly named, tagged resources from the optional node type comparison.
set -euo pipefail

: "${CLUSTER_NAME:?Set CLUSTER_NAME to the dedicated EKS test cluster}"
: "${AWS_REGION:?Set AWS_REGION to the cluster region}"
: "${NODE_STACK_NAME:?Set NODE_STACK_NAME to the temporary comparison IAM stack}"
: "${NODE_ROLE_ARN:?Set NODE_ROLE_ARN to the role output by that stack}"
NODEGROUP_NAME=${NODEGROUP_NAME:-}
SELF_MANAGED_INSTANCE_ID=${SELF_MANAGED_INSTANCE_ID:-}

case "$NODE_STACK_NAME" in atlas-node-type-compare-*) ;; *) echo 'Refusing stack name without atlas-node-type-compare- prefix.' >&2; exit 2 ;; esac
if aws cloudformation describe-stacks --stack-name "$NODE_STACK_NAME" --region "$AWS_REGION" >/dev/null 2>&1; then
  stack_role_arn=$(aws cloudformation describe-stacks --stack-name "$NODE_STACK_NAME" --region "$AWS_REGION" \
    --query "Stacks[0].Outputs[?OutputKey=='WorkerRoleArn'].OutputValue | [0]" --output text)
  [[ "$stack_role_arn" == "$NODE_ROLE_ARN" ]] || {
    echo 'NODE_ROLE_ARN does not match the temporary role stack; refusing cleanup.' >&2
    exit 1
  }
elif aws eks describe-access-entry --cluster-name "$CLUSTER_NAME" --principal-arn "$NODE_ROLE_ARN" --region "$AWS_REGION" >/dev/null 2>&1; then
  echo 'The temporary role stack is absent but its access entry remains; refusing cleanup without the stack output.' >&2
  exit 1
fi
if [[ -n "$NODEGROUP_NAME" ]]; then
  case "$NODEGROUP_NAME" in atlas-mng-compare-*) ;; *) echo 'Refusing node group name without atlas-mng-compare- prefix.' >&2; exit 2 ;; esac
  if aws eks describe-nodegroup --cluster-name "$CLUSTER_NAME" --nodegroup-name "$NODEGROUP_NAME" --region "$AWS_REGION" >/dev/null 2>&1; then
    aws eks delete-nodegroup --cluster-name "$CLUSTER_NAME" --nodegroup-name "$NODEGROUP_NAME" --region "$AWS_REGION"
    aws eks wait nodegroup-deleted --cluster-name "$CLUSTER_NAME" --nodegroup-name "$NODEGROUP_NAME" --region "$AWS_REGION"
  fi
fi

kubectl delete namespace atlas-node-type-comparison --ignore-not-found --wait=true --timeout=2m

if [[ -n "$SELF_MANAGED_INSTANCE_ID" ]]; then
  lab_tag=$(aws ec2 describe-instances --instance-ids "$SELF_MANAGED_INSTANCE_ID" --region "$AWS_REGION" \
    --query "Reservations[0].Instances[0].Tags[?Key=='container-atlas-lab'].Value | [0]" --output text 2>/dev/null || true)
  state=$(aws ec2 describe-instances --instance-ids "$SELF_MANAGED_INSTANCE_ID" --region "$AWS_REGION" \
    --query 'Reservations[0].Instances[0].State.Name' --output text 2>/dev/null || true)
  if [[ "$state" != 'None' && -n "$state" && "$state" != 'terminated' ]]; then
    [[ "$lab_tag" == 'eks-node-type-comparison' ]] || { echo 'Instance is not tagged for this lab; refusing to terminate it.' >&2; exit 1; }
    aws ec2 terminate-instances --instance-ids "$SELF_MANAGED_INSTANCE_ID" --region "$AWS_REGION"
    aws ec2 wait instance-terminated --instance-ids "$SELF_MANAGED_INSTANCE_ID" --region "$AWS_REGION"
  fi
fi

for addon in vpc-cni kube-proxy coredns; do
  if aws eks describe-addon --cluster-name "$CLUSTER_NAME" --addon-name "$addon" --region "$AWS_REGION" >/dev/null 2>&1; then
    addon_tag=$(aws eks describe-addon --cluster-name "$CLUSTER_NAME" --addon-name "$addon" --region "$AWS_REGION" \
      --query 'addon.tags.lab' --output text)
    [[ "$addon_tag" == 'eks-node-type-comparison' ]] || {
      echo "Add-on $addon is not tagged for this lab; refusing to delete it." >&2
      exit 1
    }
    aws eks delete-addon --cluster-name "$CLUSTER_NAME" --addon-name "$addon" --region "$AWS_REGION"
    aws eks wait addon-deleted --cluster-name "$CLUSTER_NAME" --addon-name "$addon" --region "$AWS_REGION"
  fi
done

if aws eks describe-access-entry --cluster-name "$CLUSTER_NAME" --principal-arn "$NODE_ROLE_ARN" --region "$AWS_REGION" >/dev/null 2>&1; then
  aws eks delete-access-entry --cluster-name "$CLUSTER_NAME" --principal-arn "$NODE_ROLE_ARN" --region "$AWS_REGION"
fi

if aws cloudformation describe-stacks --stack-name "$NODE_STACK_NAME" --region "$AWS_REGION" >/dev/null 2>&1; then
  aws cloudformation delete-stack --stack-name "$NODE_STACK_NAME" --region "$AWS_REGION"
  aws cloudformation wait stack-delete-complete --stack-name "$NODE_STACK_NAME" --region "$AWS_REGION"
fi

nodegroups=$(aws eks list-nodegroups --cluster-name "$CLUSTER_NAME" --region "$AWS_REGION" --query 'length(nodegroups)' --output text)
addons=$(aws eks list-addons --cluster-name "$CLUSTER_NAME" --region "$AWS_REGION" --query 'length(addons)' --output text)
instances=$(aws ec2 describe-instances --region "$AWS_REGION" \
  --filters Name=tag:container-atlas-lab,Values=eks-node-type-comparison Name=instance-state-name,Values=pending,running,stopping,stopped \
  --query 'length(Reservations[].Instances[])' --output text)
[[ "$nodegroups" == 0 && "$addons" == 0 && "$instances" == 0 ]] || {
  echo "Cleanup incomplete: nodegroups=$nodegroups addons=$addons tagged-instances=$instances" >&2
  exit 1
}
if aws cloudformation describe-stacks --stack-name "$NODE_STACK_NAME" --region "$AWS_REGION" >/dev/null 2>&1; then
  echo "Temporary IAM stack $NODE_STACK_NAME still exists." >&2
  exit 1
fi
echo 'Comparison workload, node group, EC2 node, add-ons, access entry, IAM role, and instance profile are removed.'
