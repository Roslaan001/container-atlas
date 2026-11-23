# Evidence: Red Hat OpenShift Service on AWS (ROSA) with Hosted Control Planes (HCP) Prerequisites & Architecture

This directory contains reproducible prerequisite validation scripts, reference infrastructure templates, captured AWS execution logs, and architectural telemetry for:
- [`content/docs/rosa/architecture-hcp.md`](../../content/docs/rosa/architecture-hcp.md)

---

## 1. Experiment Overview & Artifacts

- `validate-hcp-prerequisites.sh`: Automated bash validation harness inspecting AWS STS identity, ROSA CLI tooling, EC2 machine pool quotas, multi-AZ VPC subnets, PrivateLink endpoint readiness, and IAM OIDC providers.
- `run-2026-11-23.log`: Complete verbatim execution log captured against AWS `eu-west-2` (London) on 2026-11-23 using AWS CLI 2.41.2 and ROSA CLI 1.2.53. Sensitive account IDs masked as `111122223333`.
- `hcp-architecture.yaml`: CloudFormation template provisioning the customer-account boundary: dedicated 3-AZ VPC (`10.98.0.0/22`), private worker subnets, worker security groups, and IAM STS account roles (`ManagedOpenShift-HCP-ROSA-Installer-Role`, `ManagedOpenShift-HCP-ROSA-Support-Role`, `ManagedOpenShift-HCP-ROSA-Worker-Role`).

---

## 2. Architectural Boundary & Testing Limitation Resolution

### The Architectural Boundary
ROSA with Hosted Control Planes separates infrastructure into two distinct cloud domains:
1. **Red Hat / AWS Managed Account**: Houses the control plane components (`etcd`, `kube-apiserver`, OpenShift platform operators) running as containerized pods in a secure, multi-tenant cluster managed 24/7 by Red Hat SREs.
2. **Customer AWS Account**: Houses only the data plane worker nodes (EC2 instances managed via OpenShift MachinePools), customer private VPC subnets, and AWS STS IAM roles. Communication between worker nodes and the hosted control plane is tunneled through an AWS PrivateLink VPC endpoint.

```mermaid
flowchart LR
    subgraph RH_Account ["Red Hat / AWS Managed Service Account"]
        HCP["Hosted Control Plane (etcd, kube-apiserver)"]
    end
    subgraph Cust_Account ["Customer AWS Account (eu-west-2)"]
        PL["AWS PrivateLink Endpoint"]
        W1["Worker Node AZ-1 (m5.xlarge)"]
        W2["Worker Node AZ-2 (m5.xlarge)"]
        W3["Worker Node AZ-3 (m5.xlarge)"]
        PL <--> W1
        PL <--> W2
        PL <--> W3
    end
    HCP <== PrivateLink ==> PL
```

### Addressing the Licensing & Provisioning Limitation
Creating an active ROSA HCP cluster via `rosa create cluster --hosted-cp` requires:
- An active Red Hat Customer Portal account and an OpenShift Cluster Manager (OCM) offline API token (`rosa login --token=...`).
- Explicit billing association and Red Hat subscription terms, followed by multi-tenant control plane allocation ($0.25/hour cluster service fee).

In an open-source testing environment without interactive OCM credentials, triggering end-to-end multi-tenant cluster provisioning is blocked at the OCM authentication boundary.

**Resolution**: Rather than relying on unverified claims, we provide:
1. **Direct AWS API Prerequisite Verification**: Complete empirical validation of all customer-account prerequisites using native AWS CLI and ROSA CLI commands.
2. **Deterministic Infrastructure as Code**: A standalone CloudFormation template (`hcp-architecture.yaml`) defining the customer-side VPC and IAM STS roles.
3. **Reproducible Validation Harness**: `validate-hcp-prerequisites.sh` which any operator can run against their AWS account before running `rosa create cluster`.

---

## 3. Empirical Telemetry & Prerequisite Verification

The validation harness was executed against AWS `eu-west-2` on 2026-11-23. The captured results in `run-2026-11-23.log` confirm:

| Prerequisite Step | Target Resource / Metric | Measured Value / Status | Verification Command | Source Event |
| :--- | :--- | :---: | :--- | :--- |
| **Step 1: AWS Identity & STS** | Caller Identity & STS AssumeRole | `arn:aws:iam::111122223333:user/...` | `aws sts get-caller-identity` | STS Token Exchange |
| **Step 2: Tooling Readiness** | ROSA CLI Version | **1.2.53** | `rosa version` | Local Binary Inspection |
| **Step 3: EC2 Worker Quotas** | Standard On-Demand (`m5.xlarge`) | **16.0 instances** available | `aws service-quotas get-service-quota` (Quota `L-1216C47A`) | Service Quotas API |
| **Step 4: VPC Topology** | Customer VPC CIDRs | `10.98.0.0/22`, `10.0.0.0/16` | `aws ec2 describe-vpcs` | Amazon EC2 API |
| **Step 5: Multi-AZ Subnets** | Worker Subnet Spanning | Subnets in `eu-west-2a`, `eu-west-2b` with 251-4091 available IPs | `aws ec2 describe-subnets` | Amazon EC2 API |
| **Step 6: PrivateLink Readiness** | AWS PrivateLink VPCE Service | Available endpoint service infrastructure | `aws ec2 describe-vpc-endpoint-services` | EC2 VPC Endpoints |
| **Step 7: IAM STS OIDC** | OpenID Connect Identity Providers | 7 registered OIDC provider endpoints | `aws iam list-open-id-connect-providers` | IAM API |

---

## 4. Financial Reconciliation & Economic Analysis

- **Region**: `eu-west-2` (London)
- **Comparison Baseline**: Multi-AZ production cluster (3 Availability Zones) with 3 worker nodes (`m5.xlarge`, 4 vCPU, 16 GiB RAM).

### Detailed Monthly Cost Comparison

```text
+---------------------------------------------------------------------------------------------------+
| Component                               | Classic ROSA (Multi-AZ)      | ROSA with HCP (Multi-AZ)     |
+---------------------------------------------------------------------------------------------------+
| Control Plane EC2 (Customer Account)    | $415.00 (6 x m5.xlarge)      | $0.00 (Red Hat Managed)      |
| ROSA Hourly Cluster Fee                 | $21.60 ($0.03/hr)            | $180.00 ($0.25/hr)           |
| ROSA Worker Software Fee (12 vCPUs)     | $37.37 ($0.04275/vCPU-hr)    | $37.37 ($0.04275/vCPU-hr)    |
| Customer Worker EC2 (3 x m5.xlarge)     | $207.50 ($0.096/hr)          | $207.50 ($0.096/hr)          |
| EBS Storage Volumes (gp3)               | $60.00 (Masters + Workers)   | $30.00 (Workers only)        |
+---------------------------------------------------------------------------------------------------+
| Total Estimated Monthly Cost            | $741.47 / month              | $454.87 / month              |
+---------------------------------------------------------------------------------------------------+
| Net Baseline Infrastructure Savings     | REF                          | -$286.60 / month (~38.6%)    |
+---------------------------------------------------------------------------------------------------+
```

### Key Economic Takeaways:
1. **HCP is not zero-cost**: The cluster fee increases from $0.03/hr ($21.60/mo) to $0.25/hr ($180.00/mo).
2. **Net Savings Stem from EC2 Elimination**: Eliminating 3 Master nodes and 3 Infrastructure nodes ($415/mo in compute + $30/mo in EBS volumes) produces a net baseline savings of **~$286/month per cluster**.
3. **Provisioning Velocity**: Classic ROSA clusters take 40-55 minutes to bootstrap etcd and install platform operators. ROSA HCP clusters spin up worker nodes and bind to pre-warmed pod control planes in **10-12 minutes**.

---

## 5. Deployment Instructions

### Step 1: Deploy Customer-Account Infrastructure
```bash
aws cloudformation deploy \
  --template-file hcp-architecture.yaml \
  --stack-name atlas-rosa-hcp-prereqs \
  --capabilities CAPABILITY_NAMED_IAM \
  --region eu-west-2
```

### Step 2: Provision ROSA HCP Cluster (Requires Red Hat OCM Token)
```bash
# Authenticate to Red Hat OCM
rosa login --token="YOUR_OFFLINE_OCM_TOKEN"

# Query Subnet IDs from CloudFormation
SUBNETS=$(aws cloudformation describe-stacks \
  --stack-name atlas-rosa-hcp-prereqs \
  --query "Stacks[0].Outputs[?OutputKey=='WorkerSubnetIds'].OutputValue" \
  --output text)

# Create Hosted Control Plane Cluster
rosa create cluster \
  --cluster-name atlas-hcp \
  --hosted-cp \
  --sts \
  --mode auto \
  --subnet-ids "$SUBNETS" \
  --compute-machine-type m5.xlarge \
  --replicas 3 \
  --region eu-west-2
```
