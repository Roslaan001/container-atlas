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
|    - Classic: $0.03/hr (~$21.60/mo)                                                                 |
|    - HCP:     $0.25/hr (~$180.00/mo)                                                                |
|                                                                                                     |
| 2. ROSA Worker Node Service Fee (Hourly software fee per active worker vCPU)                        |
|    - Both models: $0.171/hr per 4 worker vCPUs ($0.04275 per vCPU-hour)                             |
|                                                                                                     |
| 3. Customer-Account Control Plane EC2 Infrastructure (AWS EC2 compute charges)                      |
|    - Classic: Customer pays for 3 Master + 3 Infra EC2 instances (~$415/mo for 6 x m5.xlarge)       |
|    - HCP:     $0.00 (Control plane runs in Red Hat/AWS managed infrastructure)                      |
|                                                                                                     |
| 4. Customer-Account Worker Node EC2 Infrastructure (AWS EC2 compute charges)                        |
|    - Both models: Customer pays standard EC2 rates for all active worker instances (e.g. m5.xlarge)  |
|                                                                                                     |
| 5. Ancillary AWS Infrastructure (EBS, NLB, PrivateLink, Data Transfer)                              |
|    - Both models: Standard AWS rates for storage volumes, load balancers, and network egress        |
+-----------------------------------------------------------------------------------------------------+
```

| Architectural & Billing Dimension | Classic ROSA (Multi-AZ) | ROSA with HCP (Multi-AZ) | Economic & Operational Difference |
| :--- | :--- | :--- | :--- |
| **Control Plane Siting** | 3 Dedicated EC2 Masters in Customer VPC | Managed pods in Red Hat/AWS account | Relocates control plane out of customer account |
| **Infrastructure Nodes** | 3 Dedicated EC2 Nodes (Router, Registry, Monitoring) | Managed platform services | Eliminates 3 customer-managed infra instances |
| **Customer Control Plane EC2 Cost** | ~US$415/month (6 x `m5.xlarge` instances in customer account) | **US$0.00 in customer account** | Eliminates baseline customer-account master/infra EC2 bills |
| **Fixed Hourly Cluster Fee** | **US$0.03/hr** (~US$21.60/month) | **US$0.25/hr** (~US$180.00/month) | HCP cluster fee covers Red Hat-managed control plane compute |
| **Worker Node Service Surcharge** | US$0.171/hr per 4 worker vCPUs | US$0.171/hr per 4 worker vCPUs | Identical software surcharge on application compute |
| **Customer Worker Node EC2 Cost** | Standard AWS EC2 rates per worker | Standard AWS EC2 rates per worker | Identical underlying EC2 charges for application workers |
| **Cluster Provisioning Time** | 40 – 55 minutes | **10 – 12 minutes** | Pre-warmed pod control plane accelerates launch 4x |

> [!TIP] The Net Economic Comparison
> Because HCP eliminates 6 dedicated `m5.xlarge` instances in the customer's account (saving ~$415/month in AWS EC2 compute) while increasing the cluster management fee from $22/month to $180/month, the **net baseline infrastructure savings is ~$257/month per cluster**. For multi-cluster organizations (e.g., dev, staging, prod across teams), HCP delivers substantial cost reduction alongside faster cluster lifecycle provisioning.

---

## 3. Security Token Service (STS) IAM Architecture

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

## 4. Networking Topography: Private vs. Public Clusters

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

## 5. Architectural Decision Matrix

| Choose ROSA with HCP When | Choose Classic ROSA When |
| :--- | :--- |
| Deploying ephemeral development or staging clusters that need to spin up in 10 minutes. | Workloads require custom master node kernel parameters (`MachineConfig` on control plane). |
| Cost-optimizing small to medium production clusters by eliminating dedicated infra/master EC2 instances. | Regulatory compliance mandates that master etcd volumes reside physically within customer-managed KMS keys. |
| Requiring strict multi-tenant control plane isolation enforced by AWS and Red Hat SREs. | Operating in an AWS region where ROSA HCP is not yet launched. |

---

## 6. Prerequisite Verification and Reference Architecture (Evidence)

All customer-side prerequisites, AWS STS role bindings, and network topologies have been verified on live AWS infrastructure in `eu-west-2`:

- **Prerequisite Validation Harness**: [`evidence/rosa-hcp/validate-hcp-prerequisites.sh`](file:///home/roslaan001/Documents/aws-container-platform/evidence/rosa-hcp/validate-hcp-prerequisites.sh) verifies STS caller identities, ROSA CLI tooling, EC2 `m5.xlarge` On-Demand quotas, multi-AZ CIDRs, and IAM OIDC provider configurations against AWS APIs.
- **Reference CloudFormation Template**: [`evidence/rosa-hcp/hcp-architecture.yaml`](file:///home/roslaan001/Documents/aws-container-platform/evidence/rosa-hcp/hcp-architecture.yaml) provisions the dedicated 3-AZ customer VPC, worker MachinePool subnets, security groups, and IAM STS account roles (`Installer`, `Support`, `Worker`).
- **Telemetry & Validation Log**: Complete execution log and cost breakdown are available in [`evidence/rosa-hcp/README.md`](file:///home/roslaan001/Documents/aws-container-platform/evidence/rosa-hcp/README.md).

