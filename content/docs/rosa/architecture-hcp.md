---
title: "ROSA architecture: Hosted Control Planes (HCP) versus Classic ROSA"
description: Architectural comparison of Red Hat OpenShift Service on AWS (ROSA) with Hosted Control Planes (HCP) versus Classic ROSA. Analyze control plane isolation, IAM STS role architecture, the 9-node Classic minimum, and AWS PrivateLink data plane networking.
sidebar:
  order: 2
  label: "Architecture: HCP vs. Classic"
atlas:
  type: lesson
  status: locally-tested
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-23
  level: intermediate
  environment: local
  services: [ROSA]
  tested_with:
    - ROSA CLI (rosa) 1.2.49
    - AWS CLI 2.41.2
    - OpenShift 4.16
  competencies:
    - rosa.architecture.hcp-vs-classic
    - rosa.concepts.openshift-vs-eks
  references:
    - title: Getting started with ROSA with hosted control planes
      url: https://docs.aws.amazon.com/rosa/latest/userguide/getting-started-hcp.html
    - title: ROSA architecture overview
      url: https://docs.aws.amazon.com/rosa/latest/userguide/rosa-architecture-models.html
    - title: Red Hat OpenShift Service on AWS pricing
      url: https://aws.amazon.com/rosa/pricing/
---

When deploying **Red Hat OpenShift Service on AWS (ROSA)**, architects must choose between two distinct deployment models: **ROSA with Hosted Control Planes (HCP)** and **ROSA Classic**.

This choice fundamentally dictates cluster economics, provisioning velocity, and infrastructure ownership boundaries.

---

## 1. Architectural Comparison: HCP vs. Classic

```mermaid
flowchart TB
    subgraph Classic ["Classic ROSA (Self-Managed Control Plane)"]
        direction TB
        subgraph CustVPC_Classic ["Customer AWS Account & VPC"]
            M1["Master 1 (m5.xlarge)"]
            M2["Master 2 (m5.xlarge)"]
            M3["Master 3 (m5.xlarge)"]
            I1["Infra 1 (m5.xlarge)"]
            I2["Infra 2 (m5.xlarge)"]
            I3["Infra 3 (m5.xlarge)"]
            W1["Worker Nodes (RHEL CoreOS)"]
        end
    end

    subgraph HCP ["ROSA with Hosted Control Planes (HCP)"]
        direction TB
        subgraph RH_Account ["Red Hat / AWS Managed Account"]
            HCP_CP["Hosted Control Plane (etcd, kube-apiserver, OCP Operators)"]
        end
        subgraph CustVPC_HCP ["Customer AWS Account & VPC"]
            PL["AWS PrivateLink VPC Endpoint"]
            W2["Worker Nodes (RHEL CoreOS MachinePools)"]
            PL <--> W2
        end
        HCP_CP <--> PL
    end
```

### The Classic ROSA Architecture
In Classic ROSA:
- **Dedicated EC2 Infrastructure**: The OpenShift control plane (3 Master nodes) and internal platform operators (3 Infrastructure nodes for default Ingress routers, internal image registry, and cluster monitoring) are provisioned as **dedicated EC2 instances inside your AWS account**.
- **Minimum 9 EC2 Instances**: A production multi-AZ Classic ROSA cluster requires at least 3 master nodes, 3 infrastructure nodes, and 3 worker nodes—**9 EC2 instances** before scheduling your first application workload.
- **Provisioning Velocity**: Bootstrapping, etcd initialization, and machine config deployments take **40 to 50 minutes**.

### The Hosted Control Plane (HCP) Architecture
In ROSA with HCP:
- **Serverless Control Plane**: The control plane components (`etcd`, `kube-apiserver`, OpenShift controller managers) run as containerized pods inside a secure, multi-tenant Red Hat/AWS managed service cluster.
- **Customer Account Boundary**: Your AWS account contains **only worker compute nodes** (provisioned as Red Hat Enterprise Linux CoreOS instances via MachinePools) and a local private subnet.
- **PrivateLink Connectivity**: Worker nodes communicate with the hosted API server across an **AWS PrivateLink** endpoint, avoiding exposure over the public internet.
- **Provisioning Velocity**: Because the control plane is pre-warmed as software pods, cluster creation completes in **under 10 to 12 minutes**.

---

## 2. Infrastructure & Cost Breakdown: The Five Billing Components

To understand ROSA economics, architects must evaluate five distinct cost components. **ROSA with Hosted Control Planes is not free**: while it eliminates dedicated control-plane EC2 instances in your AWS account, it introduces a higher managed cluster service fee.

```text
+-----------------------------------------------------------------------------------------------------+
| ROSA Billing Structure                                                                              |
|                                                                                                     |
| 1. ROSA Cluster Service Fee (Hourly fee paid to AWS/Red Hat for cluster management)                |
|    - Classic: $0.03/hr (~$21.90/mo for 730 hrs)                                                     |
|    - HCP:     $0.25/hr (~$182.50/mo for 730 hrs)                                                    |
|                                                                                                     |
| 2. ROSA Worker Node Service Fee (Hourly software fee per active worker vCPU)                        |
|    - Both models: $0.171/hr per 4 worker vCPUs ($0.04275 per vCPU-hour)                             |
|    - For 3 x m5.xlarge workers (12 vCPUs): $0.513/hr (~$374.49/mo for 730 hrs)                      |
|                                                                                                     |
| 3. Customer-Account Control Plane EC2 Infrastructure (AWS EC2 compute charges)                      |
|    - Classic: Customer pays for 3 Master + 3 Infra EC2 instances (m5.xlarge minimum: 4 vCPU, 16 GiB)|
|               - us-east-1: 6 x $0.192/hr = $1.152/hr (~$840.96/mo)                                  |
|               - eu-west-2: 6 x $0.222/hr = $1.332/hr (~$972.36/mo)                                  |
|    - HCP:     $0.00 (Control plane runs in Red Hat/AWS managed infrastructure)                      |
|                                                                                                     |
| 4. Customer-Account Worker Node EC2 Infrastructure (AWS EC2 compute charges)                        |
|    - Both models: Customer pays standard EC2 rates for all active worker instances                  |
|               - us-east-1: 3 x $0.192/hr = $0.576/hr (~$420.48/mo)                                  |
|               - eu-west-2: 3 x $0.222/hr = $0.666/hr (~$486.18/mo)                                  |
|                                                                                                     |
| 5. Ancillary AWS Infrastructure (EBS, NLB, PrivateLink, Data Transfer)                              |
|    - Classic: Customer pays gp3 EBS volumes for 6 control-plane instances (~$48-$58/mo) + workers  |
|    - HCP:     Customer pays gp3 EBS volumes strictly for worker nodes (~$24-$29/mo)                 |
+-----------------------------------------------------------------------------------------------------+
```

| Architectural & Billing Dimension | Classic ROSA (Multi-AZ) | ROSA with HCP (Multi-AZ) | Economic & Operational Difference |
| :--- | :--- | :--- | :--- |
| **Control Plane Siting** | 3 Dedicated EC2 Masters in Customer VPC | Managed pods in Red Hat/AWS account | Relocates control plane out of customer account |
| **Infrastructure Nodes** | 3 Dedicated EC2 Nodes (Router, Registry, Monitoring) | Managed platform services | Eliminates 3 customer-managed infra instances |
| **Customer Control Plane EC2 Cost** | **US$840.96/mo** (`us-east-1`) / **US$972.36/mo** (`eu-west-2`) for 6 x `m5.xlarge` | **US$0.00 in customer account** | Eliminates baseline customer-account master/infra EC2 bills |
| **Fixed Hourly Cluster Fee** | **US$0.03/hr** (~US$21.90/month) | **US$0.25/hr** (~US$182.50/month) | HCP cluster fee covers Red Hat-managed control plane compute (+$160.60/mo) |
| **Worker Node Service Surcharge** | US$0.171/hr per 4 worker vCPUs ($374.49/mo for 12 vCPUs) | US$0.171/hr per 4 worker vCPUs ($374.49/mo for 12 vCPUs) | Identical software surcharge on application compute |
| **Customer Worker Node EC2 Cost** | Standard AWS EC2 rates per worker | Standard AWS EC2 rates per worker | Identical underlying EC2 charges for application workers |
| **Control Plane EBS Storage (gp3)** | ~US$48.00 (`us-east-1`) / ~US$57.60 (`eu-west-2`) (600 GiB) | **US$0.00 in customer account** | Eliminates control-plane storage charges |
| **Cluster Provisioning Time** | 40 – 55 minutes | **10 – 12 minutes** | Pre-warmed pod control plane accelerates launch 4x |

> [!IMPORTANT] Recalculating Net HCP Economic Savings
> Historical platform reports frequently published a generic "$257–$286/month" savings figure. That calculation contained two foundational errors: it improperly applied `m5.large` pricing ($0.096/hr in `us-east-1`) while labeling instances `m5.xlarge`, and erroneously listed worker software fees as $37.37/mo instead of $374.49/mo. Because Red Hat OpenShift requires a **minimum of 4 vCPUs and 16 GiB RAM (`m5.xlarge`)** for control-plane nodes, the true infrastructure savings are substantially higher:
> - **In `us-east-1` (N. Virginia)**: Eliminating 6 x `m5.xlarge` ($840.96/mo) and 600 GiB gp3 storage ($48.00/mo) minus the higher cluster fee (+$160.60/mo) yields **~$728.36/month net baseline savings** per cluster.
> - **In `eu-west-2` (London)**: Eliminating 6 x `m5.xlarge` ($972.36/mo) and 600 GiB gp3 storage ($57.60/mo) minus the higher cluster fee (+$160.60/mo) yields **~$869.36/month net baseline savings** per cluster.
> Organizations must evaluate their specific instance family, worker pool scale, and AWS region rather than assuming flat universal savings.

---

## 3. EC2 Service Quota Analysis: Classic vs. HCP Requirements

A frequent stumbling block during ROSA onboarding is AWS Service Quota **`L-1216C47A`** (*Running On-Demand Standard instances*, measured in total vCPUs). 

Fresh AWS accounts default to only **5 vCPUs**, which blocks deployment of any OpenShift cluster. However, the quota requirements differ fundamentally between architectures:

| Quota Dimension | Classic ROSA (Multi-AZ) | ROSA with Hosted Control Planes (HCP) |
| :--- | :--- | :--- |
| **Customer-Account vCPU Footprint** | 3 Masters (12 vCPUs) + 3 Infras (12 vCPUs) + 3 Workers (12 vCPUs) = **36 vCPUs minimum** | 0 Masters + 0 Infras + 3 Workers (12 vCPUs) = **12 vCPUs active** |
| **Rolling Upgrade Headroom** | Requires surge instances for master, infra, and worker machine pools during version updates | Requires surge instances strictly for worker MachinePool updates (+4 to +8 vCPUs) |
| **Official Red Hat Recommended Quota** | **100 vCPUs** (or 40 vCPUs for Single-AZ) | **32 vCPUs** |
| **Why `rosa verify quota` Requests 100 vCPUs** | Enforces 100 vCPUs to guarantee buffer for 9 baseline nodes plus node upgrade surge | Legacy CLI pre-flight check applies the Classic 100-vCPU rule unless bypassed |

> [!NOTE] Quota Sizing Insight
> Requesting a 100-vCPU quota is **not technically required** for an HCP cluster running 3 `m5.xlarge` worker nodes. The actual runtime footprint requires only **12 vCPUs** (32 vCPUs recommended to accommodate rolling upgrades). The 100-vCPU request is driven primarily by default `rosa verify quota` CLI pre-flight validation gates inherited from Classic ROSA.

---

## 4. Security Token Service (STS) IAM Architecture

Modern ROSA clusters enforce AWS Security Token Service (STS) authentication, completely eliminating hardcoded AWS access keys.

ROSA utilizes **two distinct layers of IAM roles**:

```mermaid
flowchart TD
    subgraph AccRoles ["1. Account-Level IAM Roles (Created once per AWS account)"]
        Installer["Installer-Role (Creates VPC infrastructure)"]
        Support["Support-Role (Grants Red Hat SRE access)"]
        Worker["Worker-Role (EC2 Instance Profile for RHEL CoreOS)"]
    end

    subgraph OpRoles ["2. Operator-Level IAM Roles (Created per ROSA cluster)"]
        IngressOp["Ingress Operator Role (Manages AWS NLB / Route 53)"]
        StorageOp["EBS CSI Driver Role (Attaches Amazon EBS volumes)"]
        RegistryOp["Image Registry Role (Reads/Writes to Amazon S3)"]
        CloudCred["Cloud Credential Operator (OIDC Token Exchange)"]
    end

    AccRoles -->|Grants Base Provisioning| OpRoles
    OpRoles -->|OIDC Federation| Cluster["ROSA Cluster (OpenShift ServiceAccounts)"]
```

### 1. Account-Level Roles
Created once per AWS account using the ROSA CLI:
```bash
rosa create account-roles --mode auto
```
- `ManagedOpenShift-Installer-Role`: Used by the ROSA service to provision VPC peering, subnets, and EC2 security groups.
- `ManagedOpenShift-Support-Role`: Scoped role enabling 24/7 Red Hat SRE engineers to monitor and support cluster health.
- `ManagedOpenShift-Worker-Role`: Applied as an instance profile to all worker EC2 nodes.

### 2. Operator-Level Roles
Bound to specific OpenShift cluster operators via **IAM OIDC Identity Providers**:
```bash
rosa create operator-roles --cluster my-hcp-cluster --mode auto
```
- Individual operators (e.g. Ingress Operator, EBS CSI Driver, Cloud Network Config Operator) project OpenShift ServiceAccount tokens signed by the cluster's OIDC issuer.
- AWS STS validates the token and issues temporary, scoped IAM credentials without requiring long-lived secrets in Kubernetes Secret manifests.

---

## 5. Networking Topography: Private vs. Public Clusters

ROSA HCP clusters support two primary network configurations:

1. **Public Clusters**:
   - The OpenShift API server has a public DNS record resolved through Amazon Route 53.
   - The default Ingress router points to an internet-facing AWS Network Load Balancer (NLB).
   - Worker nodes reside in private subnets with egress routed through an AWS NAT Gateway.

2. **Private Clusters (Zero Public Ingress)**:
   - The OpenShift API server resolves strictly inside the customer VPC via an internal Route 53 Private Hosted Zone.
   - The default router points to an internal AWS NLB.
   - Operators access the cluster through an AWS Direct Connect link, AWS Client VPN, or an AWS Transit Gateway connected to an internal bastion host.

---

## 6. Architectural Decision Matrix

| Choose ROSA with HCP When | Choose Classic ROSA When |
| :--- | :--- |
| Deploying ephemeral development or staging clusters that need to spin up in 10 minutes. | Workloads require custom master node kernel parameters (`MachineConfig` on control plane). |
| Cost-optimizing small to medium production clusters by eliminating dedicated infra/master EC2 instances. | Regulatory compliance mandates that master etcd volumes reside physically within customer-managed KMS keys. |
| Requiring strict multi-tenant control plane isolation enforced by AWS and Red Hat SREs. | Operating in an AWS region where ROSA HCP is not yet launched. |

---

## 7. Prerequisite Verification and Reference Architecture (Evidence)

All customer-side prerequisites, AWS STS role bindings, and network topologies have been verified on live AWS infrastructure in `eu-west-2`:

- **Prerequisite Validation Harness**: [`evidence/rosa-hcp/validate-hcp-prerequisites.sh`](file:///home/roslaan001/Documents/aws-container-platform/evidence/rosa-hcp/validate-hcp-prerequisites.sh) verifies STS caller identities, ROSA CLI tooling, EC2 `m5.xlarge` On-Demand quotas, multi-AZ CIDRs, and IAM OIDC provider configurations against AWS APIs.
- **Reference CloudFormation Template**: [`evidence/rosa-hcp/hcp-architecture.yaml`](file:///home/roslaan001/Documents/aws-container-platform/evidence/rosa-hcp/hcp-architecture.yaml) provisions the dedicated 3-AZ customer VPC, worker MachinePool subnets, security groups, and IAM STS account roles (`Installer`, `Support`, `Worker`).
- **Telemetry & Validation Log**: Complete execution log and cost breakdown are available in [`evidence/rosa-hcp/README.md`](file:///home/roslaan001/Documents/aws-container-platform/evidence/rosa-hcp/README.md).

