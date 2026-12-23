# Evidence: Red Hat OpenShift Service on AWS (ROSA) with Hosted Control Planes (HCP) Prerequisites & Architecture

This directory contains reproducible prerequisite validation scripts, reference infrastructure templates, captured AWS execution logs, and live ROSA validation evidence for:
- [`content/docs/rosa/architecture-hcp.md`](../../content/docs/rosa/architecture-hcp.md)

---

## 1. Experiment Overview & Artifacts

- `validate-hcp-prerequisites.sh`: Automated bash validation harness inspecting AWS STS identity, ROSA CLI tooling, EC2 machine pool quotas, multi-AZ VPC subnets, PrivateLink endpoint readiness, and IAM OIDC providers.
- `run-2026-11-23.log`: Complete verbatim execution log captured against AWS `eu-west-2` (London) on 2026-11-23 using AWS CLI 2.41.2 and ROSA CLI 1.2.53. Sensitive account IDs masked as `111122223333`.
- `smoke-test-2026-11-26.md`: Sanitized live validation results for the provisioned `atlas-hcp` cluster, including worker/operator health and an HTTP route smoke test.
- `hcp-architecture.yaml`: CloudFormation template provisioning the customer-account boundary: dedicated 3-AZ VPC (`10.98.0.0/22`), private worker subnets, worker security groups, and IAM STS account roles (`ManagedOpenShift-HCP-ROSA-Installer-Role`, `ManagedOpenShift-HCP-ROSA-Support-Role`, `ManagedOpenShift-HCP-ROSA-Worker-Role`).

---

## 2. Architectural Boundary & Provisioning Status

### The Architectural Boundary
ROSA with Hosted Control Planes separates infrastructure into two distinct cloud domains:
1. **Red Hat / AWS Managed Account**: Houses the control plane components (`etcd`, `kube-apiserver`, OpenShift platform operators) running as containerized pods in a secure, multi-tenant cluster managed 24/7 by Red Hat SREs.
2. **Customer AWS Account**: Houses the data plane worker nodes (EC2 instances managed via OpenShift MachinePools), customer VPC subnets, egress networking, and AWS STS IAM roles. The current Container Atlas test cluster uses private worker subnets with NAT egress.

```mermaid
flowchart LR
    subgraph RH_Account ["Red Hat / AWS Managed Service Account"]
        HCP["Hosted Control Plane (etcd, kube-apiserver)"]
    end
    subgraph Cust_Account ["Customer AWS Account (eu-west-2)"]
        NAT["NAT Gateway egress"]
        W1["Worker Node AZ-1 (m5.xlarge)"]
        W2["Worker Node AZ-2 (m5.xlarge)"]
        W3["Worker Node AZ-3 (m5.xlarge)"]
        NAT --> W1
        NAT --> W2
        NAT --> W3
    end
    HCP <== ROSA managed connectivity ==> Cust_Account
```

### Addressing the Licensing & Provisioning Limitation
Creating an active ROSA HCP cluster via `rosa create cluster --hosted-cp` requires:
- An active Red Hat Customer Portal account and an OpenShift Cluster Manager (OCM) offline API token (`rosa login --token=...`).
- Explicit billing association and Red Hat subscription terms, followed by multi-tenant control plane allocation ($0.25/hour cluster service fee).

The 2026-11-23 log and 2026-11-26 smoke test are historical runs. On 2026-12-22, the authenticated OCM account listed no clusters. A new ROSA HCP cluster named `atlas-rosa-lab` was then created in `eu-west-2` on OpenShift 4.22.25 with two `m5.xlarge` workers in one data-plane Availability Zone. Both workers reached `Ready`, and the core cluster operators reported available.

The cluster uses the customer VPC defined by `hcp-architecture.yaml` and has an `atlas-users` HTPasswd identity provider. The `roslaan001` user was granted the `cluster-admins` role. A local, ignored kubeconfig and login file are kept under `.rosa-local/` in the workspace.

### Live AWS run on 2026-12-22

The private worker route in the existing VPC pointed to a NAT gateway that AWS no longer had. The CloudFormation stack still reported its old NAT resource as created, so the stack had drifted. A replacement NAT gateway and Elastic IP were created in the existing public subnet and the worker route was changed to use them. ROSA then brought up both workers. The evidence lab in [`content/docs/rosa/first-application-lab.mdx`](../../content/docs/rosa/first-application-lab.mdx) deployed the sample app, received `Hello OpenShift!` through its public Route, and confirmed project cleanup.

The replacement NAT gateway and Elastic IP are tagged `Name=atlas-rosa-hcp-nat-repair` and are not tracked by the original CloudFormation stack. Keep them while the cluster is in use. After deleting the ROSA cluster, remove the worker route, NAT gateway, and tagged Elastic IP before deleting the prerequisite stack. The NAT gateway and Elastic IP continue to incur AWS charges while they exist.

---

## 3. Empirical Telemetry & Prerequisite Verification

The validation harness was executed against AWS `eu-west-2` on 2026-11-23. The captured results in `run-2026-11-23.log` confirm:

| Prerequisite Step | Target Resource / Metric | Measured Value / Status | Verification Command | Source Event |
| :--- | :--- | :---: | :--- | :--- |
| **Step 1: AWS Identity & STS** | Caller Identity & STS AssumeRole | `arn:aws:iam::111122223333:user/...` | `aws sts get-caller-identity` | STS Token Exchange |
| **Step 2: Tooling Readiness** | ROSA CLI Version | **1.2.53** | `rosa version` | Local Binary Inspection |
| **Step 3: EC2 Worker Quotas** | Standard On-Demand (`m5.xlarge`) | **16.0 instances (64 vCPUs)** available (Exceeds HCP 32 vCPU min; 100 vCPU CLI gate pending Case 179544398600903) | `aws service-quotas get-service-quota` (Quota `L-1216C47A`) | Service Quotas API |
| **Step 4: VPC Topology** | Customer VPC CIDRs | `10.98.0.0/22`, `10.0.0.0/16` | `aws ec2 describe-vpcs` | Amazon EC2 API |
| **Step 5: Multi-AZ Subnets** | Worker Subnet Spanning | Subnets in `eu-west-2a`, `eu-west-2b` with 251-4091 available IPs | `aws ec2 describe-subnets` | Amazon EC2 API |
| **Step 6: PrivateLink Readiness** | AWS PrivateLink VPCE Service | Available endpoint service infrastructure | `aws ec2 describe-vpc-endpoint-services` | EC2 VPC Endpoints |
| **Step 7: IAM STS OIDC** | OpenID Connect Identity Providers | 7 registered OIDC provider endpoints | `aws iam list-open-id-connect-providers` | IAM API |

---

## 4. Financial Reconciliation & Economic Analysis

- **Region Evaluated**: `eu-west-2` (London) vs. `us-east-1` (N. Virginia)
- **Comparison Baseline**: Multi-AZ production cluster (3 Availability Zones) with 3 worker nodes (`m5.xlarge`, 4 vCPU, 16 GiB RAM).
- **Billing Period**: Standard 730-hour operating month.

### Detailed Monthly Cost Comparison (`eu-west-2` London)

The estimates below cover the listed cluster, worker, and EBS components. They exclude NAT Gateway hourly and data-processing charges, data transfer, load balancers, and application-specific resources. The active cluster and NAT Gateway continue to incur charges while running; verify current AWS billing before using these baseline estimates for budgeting.

```text
+---------------------------------------------------------------------------------------------------+
| Component                               | Classic ROSA (Multi-AZ)      | ROSA with HCP (Multi-AZ)     |
+---------------------------------------------------------------------------------------------------+
| Control Plane EC2 (Customer Account)    | $972.36 (6 x m5.xlarge)      | $0.00 (Red Hat Managed)      |
| ROSA Hourly Cluster Fee                 | $21.90 ($0.03/hr)            | $182.50 ($0.25/hr)           |
| ROSA Worker Software Fee (12 vCPUs)     | $374.49 ($0.04275/vCPU-hr)   | $374.49 ($0.04275/vCPU-hr)   |
| Customer Worker EC2 (3 x m5.xlarge)     | $486.18 ($0.222/hr)          | $486.18 ($0.222/hr)          |
| EBS Storage Volumes (gp3)               | $86.40 (9 x 100 GiB)         | $28.80 (3 x 100 GiB)         |
+---------------------------------------------------------------------------------------------------+
| Total Estimated Monthly Cost            | $1,941.33 / month            | $1,071.97 / month            |
+---------------------------------------------------------------------------------------------------+
| Net Baseline Infrastructure Savings     | BASELINE                     | -$869.36 / month (~44.8%)    |
+---------------------------------------------------------------------------------------------------+
```

### Detailed Monthly Cost Comparison (`us-east-1` N. Virginia)

```text
+---------------------------------------------------------------------------------------------------+
| Component                               | Classic ROSA (Multi-AZ)      | ROSA with HCP (Multi-AZ)     |
+---------------------------------------------------------------------------------------------------+
| Control Plane EC2 (Customer Account)    | $840.96 (6 x m5.xlarge)      | $0.00 (Red Hat Managed)      |
| ROSA Hourly Cluster Fee                 | $21.90 ($0.03/hr)            | $182.50 ($0.25/hr)           |
| ROSA Worker Software Fee (12 vCPUs)     | $374.49 ($0.04275/vCPU-hr)   | $374.49 ($0.04275/vCPU-hr)   |
| Customer Worker EC2 (3 x m5.xlarge)     | $420.48 ($0.192/hr)          | $420.48 ($0.192/hr)          |
| EBS Storage Volumes (gp3)               | $72.00 (9 x 100 GiB)         | $24.00 (3 x 100 GiB)         |
+---------------------------------------------------------------------------------------------------+
| Total Estimated Monthly Cost            | $1,729.83 / month            | $1,001.47 / month            |
+---------------------------------------------------------------------------------------------------+
| Net Baseline Infrastructure Savings     | BASELINE                     | -$728.36 / month (~42.1%)    |
+---------------------------------------------------------------------------------------------------+
```

### Deconstruction of the Erroneous "$257–$286/month" Claim:
1. **The Origin of the Miscalculation**: Historical reports published a flat savings claim of $257–$286/mo. That number stemmed from applying `m5.large` pricing ($0.096/hr in `us-east-1` for 720 hrs = $414.72) while labeling the instances `m5.xlarge`, then subtracting the cluster fee increase ($180 - $21.60 = $158.40) to reach ~$256.32 (~$257), or ~$286 when adding $30 EBS.
2. **Architectural Reality**: OpenShift master nodes strictly require 4 vCPUs and 16 GiB RAM (`m5.xlarge` minimum); `m5.large` cannot run OpenShift control planes.
3. **True Baseline Savings**: When evaluating supported `m5.xlarge` instances, net customer infrastructure savings are **$728.36/mo in `us-east-1`** and **$869.36/mo in `eu-west-2`**.
4. **HCP is not zero-cost**: The cluster fee increases from $0.03/hr ($21.90/mo) to $0.25/hr ($182.50/mo), but this is substantially offset by the elimination of 6 dedicated customer EC2 instances and 600 GiB gp3 storage.
5. **Worker Software Fees**: $0.04275 per worker vCPU-hour across 12 vCPUs equals $0.513/hr ($374.49/mo for 730h), which is identical across both architectures.
6. **Provisioning Velocity**: Classic ROSA clusters take 40-55 minutes to bootstrap etcd and install platform operators. ROSA HCP clusters spin up worker nodes and bind to pre-warmed pod control planes in **10-12 minutes**.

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
