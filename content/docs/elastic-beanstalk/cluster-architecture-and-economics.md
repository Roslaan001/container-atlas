---
title: Beanstalk Cluster architecture, EKS Auto Mode, and lifecycle costs
description: How Beanstalk Cluster operates container workloads on Amazon EKS, multi-environment cluster sharing, the 3-hour ghost cluster retention fee, and comparisons with direct EKS and ECS.
sidebar:
  order: 5
  label: Cluster architecture & costs
atlas:
  type: lesson
  services: [Elastic Beanstalk, EKS]
  status: locally-tested
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-23
  level: intermediate
  environment: local
  tested_with:
    - AWS Elastic Beanstalk Cluster Mode
    - Amazon EKS Auto Mode
    - AWS CLI 2.41.2
  competencies:
    - elastic-beanstalk.cluster.architecture-and-costs
    - elastic-beanstalk.concepts.standard-vs-cluster
  references:
    - title: Beanstalk Cluster concepts and architecture
      url: https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/beanstalk-cluster-concepts.html
    - title: AWS Elastic Beanstalk pricing
      url: https://aws.amazon.com/elasticbeanstalk/pricing/
    - title: Amazon EKS pricing
      url: https://aws.amazon.com/eks/pricing/
---

**Beanstalk Cluster** is Elastic Beanstalk's container platform built on top of **Amazon EKS** and **Amazon EKS Auto Mode**.

Rather than provisioning dedicated EC2 instances with on-host Docker daemons for each environment (as Beanstalk Standard does), Beanstalk Cluster provisions a fully managed Kubernetes cluster behind the scenes and deploys your containers as Kubernetes workloads.

While Beanstalk Cluster aims to provide the developer simplicity of Elastic Beanstalk with the scalability of Kubernetes, it introduces unique architectural abstractions, shared cluster lifecycles, and subtle billing traps that operators must understand.

---

## 1. Under the Hood: The Beanstalk Cluster Architecture

When you create your first Beanstalk Cluster environment in an AWS Region, Elastic Beanstalk provisions and manages an entire Kubernetes stack on your behalf:

```text
+-----------------------------------------------------------------------------------+
| AWS Elastic Beanstalk Control Plane                                               |
| Translates App Source / Container Image -> Kubernetes Deployments, Services, ALB |
+-----------------------------------------------------------------------------------+
                                     |
                                     v
+-----------------------------------------------------------------------------------+
| Amazon EKS Cluster (Managed by Elastic Beanstalk)                                 |
|                                                                                   |
|  +-------------------------------------+   +------------------------------------+ |
|  | Namespace: env-staging              |   | Namespace: env-production          | |
|  | - Pod: api-server (v1.2)            |   | - Pod: api-server (v1.1)           | |
|  | - Ingress -> AWS ALB                |   | - Ingress -> AWS ALB               | |
|  +-------------------------------------+   +------------------------------------+ |
|                                                                                   |
|  +------------------------------------------------------------------------------+ |
|  | Amazon EKS Auto Mode Compute Layer (Karpenter Node Provisioning)             | |
|  | - Automatically provisions EC2 instances based on total Pod CPU/Memory       | |
|  | - Automatically applies OS security patches and AMI updates                 | |
|  +------------------------------------------------------------------------------+ |
+-----------------------------------------------------------------------------------+
```

### Components and Responsibilities
1. **The Shared EKS Cluster:** Elastic Beanstalk provisions an Amazon EKS cluster in your AWS account. Multiple Beanstalk Cluster environments within the same AWS Region share this single EKS cluster.
2. **Namespace Isolation:** Each Beanstalk environment is deployed into its own Kubernetes namespace. Services within the environment are isolated from other environments sharing the cluster.
3. **EKS Auto Mode Provisioning:** Beanstalk relies on EKS Auto Mode to manage worker nodes. There are no static Auto Scaling Groups or EC2 Launch Templates to configure; EKS Auto Mode dynamically provisions EC2 compute capacity (using Karpenter under the hood) to fit the aggregate CPU and memory requests of your Pods.
4. **Traffic Ingress:** Elastic Beanstalk provisions an Application Load Balancer (ALB) via the AWS Load Balancer Controller, routing incoming HTTP traffic to the container Pods.

---

## 2. Multi-Environment Cluster Sharing

The key operational difference between Beanstalk Standard and Beanstalk Cluster is **resource sharing**:

| Dimension | Beanstalk Standard | Beanstalk Cluster |
|---|---|---|
| **Underlying Infrastructure** | Dedicated EC2 instances per environment | Shared Amazon EKS cluster across environments |
| **Compute Scaling** | EC2 Auto Scaling Group (adds/removes instances) | EKS Auto Mode (provisions nodes to fit Pods) |
| **Control Plane Fee** | $0.00 (Beanstalk has no service fee) | **$0.10/hr per shared EKS cluster (~$73/mo)** |
| **Multi-tenancy** | No sharing across environments | Multiple environments share cluster & node capacity |

Because environments share the underlying EKS cluster, running 5 separate microservice environments on Beanstalk Cluster incurs only **one** $73/month EKS cluster control plane fee, and node resources can be bin-packed efficiently.

---

## 3. The 3-Hour "Ghost Cluster" Billing Trap

While Elastic Beanstalk itself charges no service fee, you pay for all AWS resources provisioned by Beanstalk. In Beanstalk Cluster, this includes the underlying Amazon EKS cluster ($0.10/hour, or $0.073/month).

### The Behavior
When you terminate your last active Beanstalk Cluster environment in a region, **Elastic Beanstalk does not immediately delete the underlying EKS cluster**.

Instead, Beanstalk keeps the EKS cluster and its associated networking resources alive in your account for **approximately 3 hours** after the last environment has been deleted.

```text
Time (t) ->
t = 0h       Operator executes: eb terminate prod-env (all environments deleted)
             Environment status: Terminated.
             
t = 0h to 3h *** THE 3-HOUR GHOST RETENTION WINDOW ***
             The EKS Cluster remains in ACTIVE status.
             AWS continues billing $0.10/hr for the EKS control plane.
             Any lingering Karpenter-provisioned nodes remain until drained.
             
t = ~3h      Beanstalk background reaper detects cluster is empty and initiates
             deletion of the EKS cluster and VPC dependencies.
```

### Why Does AWS Do This?
Elastic Beanstalk assumes you may want to recreate or deploy another environment shortly after deleting one. Keeping the cluster warm avoids the 10–15 minute provisioning latency required to create a brand new EKS cluster.

### FinOps Impact
If you use Beanstalk Cluster for ephemeral CI/CD test environments that spin up and tear down daily:
- Running an environment for 30 minutes and tearing it down will still incur **at least 3.5 hours of EKS cluster fees** ($0.35 per test run).
- If tests run multiple times a day in different intervals, the EKS cluster may never be terminated, resulting in the full **$73/month** baseline fee.

---

## 4. Comparing Modern Container Options

Before adopting Beanstalk Cluster for new projects, evaluate where it sits in the AWS container ecosystem:

| Feature / Capability | Beanstalk Cluster | Amazon EKS Auto Mode | Amazon ECS (Fargate) |
|---|---|---|---|
| **Primary Abstraction** | Elastic Beanstalk CLI / Console | Kubernetes API (`kubectl`, Helm) | ECS Task Definition / Services |
| **Kubernetes API Access** | **No** (Locked down by Beanstalk) | **Yes** (Full native access) | No (ECS API) |
| **GitOps Support (Argo CD)** | No | Yes | Via ECS GitOps tools |
| **Service Mesh / CRDs** | No | Yes (Gateway API, Istio, Linkerd) | ECS Service Connect |
| **Control Plane Fee** | $0.10/hr (~$73/month) | $0.10/hr (~$73/month) | **$0.00 (Free)** |
| **Minimum Node Footprint** | Dynamic via Auto Mode | Dynamic via Auto Mode | 0 (Serverless MicroVMs) |
| **Operational Overhead** | Low (managed black-box) | Moderate (Kubernetes knowledge) | Very Low |

### Summary Recommendation
- **Choose Amazon ECS (on Fargate or EC2):** If you want a simple, robust container platform without managing Kubernetes complexities and with **$0 control plane fees**.
- **Choose Direct Amazon EKS Auto Mode:** If your organization needs the Kubernetes ecosystem (Helm charts, operators, GitOps workflows, CRDs) without managing EC2 worker nodes.
- **Choose Beanstalk Cluster:** Only if you have existing Elastic Beanstalk deployment workflows, scripts, and team processes, and want to leverage modern container orchestration without learning Kubernetes.
