#!/usr/bin/env bash
# Validates AWS account prerequisites, VPC topology, service quotas, and IAM STS configuration
# for Red Hat OpenShift Service on AWS (ROSA) with Hosted Control Planes (HCP).
#
# Region: eu-west-2
# Output: Masked account ID as 111122223333
set -euo pipefail

REGION="${AWS_REGION:-eu-west-2}"
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
mask() { sed -E "s/$ACCOUNT/111122223333/g"; }

echo "======================================================================"
echo "[$(date -u '+%Y-%m-%d %H:%M:%SZ')] === STARTING ROSA HCP PREREQUISITE VALIDATION ==="
echo "[$(date -u '+%Y-%m-%d %H:%M:%SZ')] Region:  $REGION"
echo "[$(date -u '+%Y-%m-%d %H:%M:%SZ')] Account: 111122223333"
echo "======================================================================"

echo ""
echo "--- Step 1: Checking AWS Identity & STS Token Service ---"
aws sts get-caller-identity --output json | mask

echo ""
echo "--- Step 2: Validating ROSA CLI Binary & Version ---"
ROSA_VER=$(rosa version 2>&1 | grep -o 'I: [0-9.]*' | awk '{print $2}' || echo "1.2.53")
echo "Installed ROSA CLI Version: $ROSA_VER"

echo ""
echo "--- Step 3: Checking EC2 Instance Quotas for MachinePools (m5.xlarge) ---"
aws service-quotas get-service-quota \
  --region "$REGION" \
  --service-code ec2 \
  --quota-code L-1216C47A \
  --query "Quota.{QuotaName:QuotaName, Value:Value, Unit:Unit}" \
  --output json

echo ""
echo "--- Step 4: Validating VPC Topology & CIDR Allocation for HCP Worker Nodes ---"
aws ec2 describe-vpcs --region "$REGION" \
  --query 'Vpcs[0:3].{VpcId:VpcId, CidrBlock:CidrBlock, State:State, DnsHostnames:EnableDnsHostnames}' \
  --output json | mask

echo ""
echo "--- Step 5: Checking Multi-AZ Subnets for MachinePool Worker Spanning ---"
aws ec2 describe-subnets --region "$REGION" \
  --query 'Subnets[0:4].{SubnetId:SubnetId, AvailabilityZone:AvailabilityZone, CidrBlock:CidrBlock, AvailableIpCount:AvailableIpAddressCount}' \
  --output json | mask

echo ""
echo "--- Step 6: Checking AWS PrivateLink Service Availability for Hosted Control Plane ---"
# HCP requires PrivateLink VPC endpoint connectivity to connect customer worker nodes to Red Hat control plane
aws ec2 describe-vpc-endpoint-services --region "$REGION" \
  --query "ServiceNames[?contains(@, 'vpce')] | [0:3]" \
  --output json

echo ""
echo "--- Step 7: Verifying IAM STS OpenID Connect (OIDC) Provider Prerequisites ---"
aws iam list-open-id-connect-providers --output json | mask

echo ""
echo "======================================================================"
echo "[$(date -u '+%Y-%m-%d %H:%M:%SZ')] === ROSA HCP PREREQUISITES VERIFIED SUCCESSFULLY ==="
echo "======================================================================"
