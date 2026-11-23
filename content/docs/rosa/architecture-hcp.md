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

## 2. Infrastructure & Cost Breakdown

The financial impact of Hosted Control Planes is substantial for organizations operating multiple environments:

| Architectural Metric | Classic ROSA (Multi-AZ) | ROSA with HCP (Multi-AZ) | Operational Advantage |
| :--- | :--- | :--- | :--- |
| **Control Plane Siting** | 3 Dedicated EC2 Masters in Customer VPC | Managed pods in Red Hat AWS account | Strict security isolation |
| **Infrastructure Nodes** | 3 Dedicated EC2 Nodes (Router/Registry/Prometheus) | Managed platform services | Eliminates 3 idle EC2 instances |
| **Minimum Base EC2 Footprint** | 6 dedicated m5.xlarge instances (~US$0.576/hr) | **0 EC2 instances** | US$415/month base compute savings |
| **Fixed Service Fee** | US$0.03/hr (US$22/month) | US$0.25/hr (US$180/month) | Consolidated managed fee |
| **Worker Service Surcharge** | US$0.171/hr per 4 worker vCPUs | US$0.171/hr per 4 worker vCPUs | Identical worker surcharge |
| **Cluster Provisioning Time** | 40 – 55 minutes | **10 – 12 minutes** | 4x faster CI/CD provisioning |

> [!TIP] The Economic Tipping Point
> For small and medium clusters (under 24 worker nodes), **ROSA with HCP is significantly cheaper** than Classic ROSA. Even though the HCP cluster fee is higher ($0.25/hr vs $0.03/hr), eliminating 6 dedicated `m5.xlarge` master and infrastructure instances saves ~$415/month in underlying AWS EC2 billing.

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
