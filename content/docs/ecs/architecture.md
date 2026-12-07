---
title: "Amazon ECS architecture: Control plane, compute, and the service scheduler"
description: An in-depth engineering guide to Amazon ECS internals. How the ECS control plane orchestrates tasks, how the service scheduler reconciles desired state, and architectural trade-offs across Fargate, EC2, ECS Anywhere, and Express Mode.
sidebar:
  order: 2
  label: "Architecture & internals"
atlas:
  type: lesson
  status: locally-tested
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-23
  level: intermediate
  environment: local
  services: [ECS, Fargate]
  tested_with:
    - AWS CLI 2.41.2
    - Amazon ECS API 2014-11-13
  competencies:
    - ecs.concepts.architecture
    - ecs.concepts.task-definition
  references:
    - title: Amazon ECS architectural principles
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/Welcome.html
    - title: Amazon ECS service scheduler
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/ecs_services.html
    - title: AWS Fargate compute architecture
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/AWS_Fargate.html
    - title: Amazon ECS Capacity Providers
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/cluster-capacity-providers.html
    - title: Amazon ECS Gateway overview and managed ingress
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/gateway-overview.html
    - title: Amazon ECS Infrastructure Role for Express Gateway Services
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/infrastructure_IAM_role.html
  known_limitations:
    - Focuses on ECS core orchestration, compute models, and managed ingress. Storage volumes (EFS and EBS integration) and detailed task networking are explored in dedicated companion lessons.
---

Amazon Elastic Container Service (ECS) is AWS's native container orchestrator. Unlike Kubernetes, which requires managing complex distributed etcd consensus stores, kube-apiservers, and multiple independent controllers, Amazon ECS separates the **global managed control plane** entirely from customer workloads.

Understanding the mechanics of the ECS control plane, the reconciliation loop of the **service scheduler**, and how capacity is bound to clusters is essential for architecting reliable, cost-effective container platforms on AWS.

---

## 1. Control Plane vs. Data Plane Architecture

Amazon ECS divides responsibilities into two distinct planes:

```text
┌────────────────────────────────────────────────────────────────────────┐
│                      AMAZON ECS CONTROL PLANE                          │
│                                                                        │
│  ┌─────────────────────────┐         ┌──────────────────────────────┐  │
│  │      ECS Frontend       │         │       ECS State Engine       │  │
│  │ (API, Auth, Validation) │◄───────►│  (Global Key-Value Store)    │  │
│  └────────────┬────────────┘         └──────────────┬───────────────┘  │
│               │                                     │                  │
│               ▼                                     ▼                  │
│  ┌─────────────────────────┐         ┌──────────────────────────────┐  │
│  │    Service Scheduler    │◄───────►│    Task Placement Engine     │  │
│  │ (State Reconciliation)  │         │ (Binpack, Spread, Affinity)  │  │
│  └────────────┬────────────┘         └──────────────┬───────────────┘  │
└───────────────┼─────────────────────────────────────┼──────────────────┘
                │ AWS API Calls                       │ Agent Heartbeats
                ▼                                     ▼
┌────────────────────────────────────────────────────────────────────────┐
│                        DATA PLANE (YOUR COMPUTE)                       │
│                                                                        │
│   AWS Fargate (Serverless)               ECS on EC2 (Instances)        │
│  ┌────────────────────────┐         ┌──────────────────────────────┐   │
│  │ MicroVM (Firecracker)  │         │ EC2 Host (Amazon Linux 2023) │   │
│  │ ┌────────────────────┐ │         │  ┌────────────────────────┐  │   │
│  │ │ Task Containers    │ │         │  │ ecs-agent (Golang)     │  │   │
│  │ └────────────────────┘ │         │  └───────────┬────────────┘  │   │
│  │ ┌────────────────────┐ │         │  ┌───────────▼────────────┐  │   │
│  │ │ Dedicated Task ENI │ │         │  │ containerd / docker    │  │   │
│  │ └────────────────────┘ │         │  └───────────┬────────────┘  │   │
│  └────────────────────────┘         │  ┌───────────▼────────────┐  │   │
│                                     │  │ Task 1    │ Task 2     │  │   │
│                                     │  └───────────┴────────────┘  │   │
│                                     └──────────────────────────────┘   │
└────────────────────────────────────────────────────────────────────────┘
```

### The Control Plane
The ECS control plane is a regional, multi-tenant AWS service operated without charge (you only pay for the underlying compute resources you launch).
- **State Engine**: An internal, highly concurrent distributed datastore that maintains cluster state, task metadata, and container instance capacity without exposing etcd tuning to operators.
- **Service Scheduler**: The background reconciliation engine responsible for maintaining the desired number of tasks, executing rolling deployments, and handling Availability Zone balance.
- **Task Placement Engine**: Computes candidate container instances for task placement using configured strategies (`binpack`, `spread`, `random`) and constraints (`distinctInstance`, `memberOf`).

### The Data Plane
Your workloads run on one of three compute environments:
1. **AWS Fargate**: Serverless execution environment where tasks run in isolated, dedicated MicroVMs (managed via AWS Firecracker). You manage no EC2 instances, kernel versions, or container daemons.
2. **ECS on EC2**: Traditional EC2 instances running the open-source **Amazon ECS Container Agent** (`amazon-ecs-agent`). The agent communicates with the ECS control plane via secure WebSocket connections and orchestrates local containers using `containerd`/Docker.
3. **ECS Anywhere**: Extends the ECS control plane to on-premises servers, bare metal, or virtual machines registered via AWS Systems Manager (SSM).

---

## 2. Core Architectural Abstractions

Four core primitives define any ECS workload:

```text
Cluster
  └── Capacity Providers (Fargate, Fargate Spot, EC2 ASG)
        └── Service (Desired Count: 3, Deployment Controller: ECS)
              ├── Task Definition (Family: orders-api, Revision: 4)
              │     ├── Container Definition: web (Port: 8080, Essential: true)
              │     └── Container Definition: log-router (FluentBit sidecar)
              └── Running Tasks
                    ├── Task A (arn:aws:ecs:.../task-1) ──► Target Group (Healthy)
                    ├── Task B (arn:aws:ecs:.../task-2) ──► Target Group (Healthy)
                    └── Task C (arn:aws:ecs:.../task-3) ──► Target Group (Healthy)
```

### 1. Cluster
A logical grouping of tasks, services, and associated compute capacity providers. Clusters act as resource boundaries for IAM policies, CloudWatch Container Insights metric aggregations, and Service Connect service meshes.

### 2. Task Definition
An immutable, versioned declarative blueprint registered under a **Family** name (e.g. `checkout:1`, `checkout:2`). It specifies:
- **Container definitions**: Docker image URI, CPU/memory limits, entrypoint, environment variables, secrets from Secrets Manager / SSM, and port mappings.
- **Resource dimensions**: Task-level CPU and memory allocation (enforced rigidly by Fargate; optional on EC2).
- **Network Mode**: `awsvpc`, `bridge`, `host`, or `none`.
- **IAM Roles**: The distinction between the `executionRoleArn` (for infrastructure prep) and `taskRoleArn` (for runtime application permissions).

### 3. Task
The atomic instantiation of a task definition. A task consists of one or more co-located containers (such as an application container and an observability sidecar) running on the same underlying host and sharing the same network namespace (in `awsvpc` mode).
- **One-off Tasks (`RunTask`)**: Standalone executions for database schema migrations, periodic batch processing, or backup scripts.
- **Service Tasks**: Managed tasks launched and supervised by a service controller.

### 4. Service
The long-running controller that ensures the desired count of tasks is consistently maintained across Availability Zones. The service registers tasks with Elastic Load Balancing (ALB/NLB) target groups, performs health-check driven rolling deployments, initiates automated rollbacks via deployment circuit breakers, and interfaces with Application Auto Scaling.

---

## 3. The ECS Service Scheduler Mechanics

The ECS Service Scheduler operates as an asynchronous, declarative control loop:

```text
                        ┌────────────────────────┐
                        │ Read Desired Task State│
                        │   (DesiredCount: 3)    │
                        └───────────┬────────────┘
                                    │
                                    ▼
                        ┌────────────────────────┐
                        │ Query Current Tasks    │
                        │ (Healthy: 2, Stopped: 1│
                        └───────────┬────────────┘
                                    │
                         Is Current < Desired?
                                    │
                    ┌───────────────┴───────────────┐
                    ▼ YES                           ▼ NO (Current == Desired)
        ┌───────────────────────┐           ┌───────────────────────┐
        │ Select AZ / Instance  │           │ Sleep until next tick │
        │ via Placement Engine  │           │   or Service Event    │
        └───────────┬───────────┘           └───────────────────────┘
                    │
                    ▼
        ┌───────────────────────┐
        │  Call RunTask (ECS)   │
        └───────────┬───────────┘
                    │
                    ▼
        ┌───────────────────────┐
        │ Attach to Target Group│
        │ & Wait for ELB Health │
        └───────────────────────┘
```

### Key Responsibilities of the Scheduler:
1. **Reconciliation**: When an essential container crashes or a host EC2 instance is terminated, the scheduler immediately detects the discrepancy between `runningCount` and `desiredCount` and initiates a replacement task.
2. **Availability Zone Rebalancing**: The scheduler actively balances tasks across the subnets specified in the service's `networkConfiguration`. If an entire AZ suffers an outage, the scheduler distributes replacement tasks evenly across remaining healthy AZs.
3. **Deployment Orchestration**: During a service update, the scheduler evaluates `minimumHealthyPercent` and `maximumPercent` to calculate exactly how many new tasks can be launched before old tasks are drained and terminated.

---

## 4. Comparing Compute Models: Fargate vs. EC2 vs. Anywhere vs. Express Mode

| Dimension | AWS Fargate | ECS on EC2 | ECS Anywhere | ECS Express Mode |
|---|---|---|---|---|
| **Underlying Host** | Fully managed MicroVM | Customer-managed EC2 instance | Customer on-premise hardware / VM | Fully managed AWS infrastructure |
| **Management Overhead** | Zero host patching, zero OS upgrades | OS patching, AMI maintenance, Docker/agent updates | Physical server maintenance, SSM agent, network connectivity | Zero infrastructure management |
| **Networking Mode** | Strictly `awsvpc` (Dedicated ENI) | `awsvpc`, `bridge`, `host`, `none` | `awsvpc` (with specific CNI), `host`, `bridge` | Abstracted managed networking |
| **Privileged Containers** | Unsupported | Supported (`privileged: true`) | Supported | Unsupported |
| **GPU Acceleration** | Unsupported | Supported (G4dn, G5, P4 instances) | Supported | Unsupported |
| **Startup Latency** | ~20–45s (MicroVM + ENI provisioning) | ~2–5s (pre-warmed host, cached image) | Variable based on hardware/network | ~10–20s |
| **Cost Model** | Per vCPU-second and GB-second | Hourly EC2 instance cost + EBS | Fixed hardware cost + $0.01025/hr per managed instance | Simplified flat capacity billing |
| **Target Workload** | Web services, microservices, APIs, scheduled jobs | Large-scale workloads, daemon sets, GPUs, extreme bin-packing | Hybrid cloud, data locality, edge computing | Quick prototyping and early development |

---

## 5. Architectural Decision Matrix

```text
Does your workload require GPUs, privileged mode, or custom kernel modules?
  ├── YES ──► Use ECS on EC2 with Capacity Providers
  └── NO  ──► Do you have strict compliance rules demanding on-premises hardware?
                ├── YES ──► Use ECS Anywhere
                └── NO  ──► Does the workload need sub-second task startup from warm cached layers?
                              ├── YES ──► Use ECS on EC2 (Pre-warmed instances)
                              └── NO  ──► Use AWS Fargate (Recommended default for 90% of cloud workloads)
```

> [!TIP]
> **Architectural Recommendation**: Default to **AWS Fargate** for all stateless web applications, APIs, and background queue workers. Reserve **ECS on EC2** for workloads requiring GPU compute, specialized instance families, custom daemon sets, or ultra-dense bin packing where EC2 pricing arbitrage delivers proven cost reductions.

---

## 6. Ingress Architectures: Application Load Balancers, ECS Gateway, and Express Mode

Exposing containerized workloads running on Amazon ECS to external clients involves distinct architectural patterns depending on multi-tenancy requirements, team ownership boundaries, and operational complexity.

```text
Traditional ALB per Service                 Amazon ECS Gateway (Shared Managed Ingress)
───────────────────────────                 ───────────────────────────────────────────
┌─────────────────────────┐                 ┌─────────────────────────────────────────┐
│ Dedicated ALB ($16+/mo) │                 │  Account Gateway (hostSharedAlb)        │
└────────────┬────────────┘                 │  - Centralized Subnets & SecGroups      │
             │                              │  - Up to 25 Services per Shared ALB     │
             ▼                              └────────────────────┬────────────────────┘
┌─────────────────────────┐                                      │ Host-based routing
│ Service Target Group    │                         ┌────────────┴────────────┐
└────────────┬────────────┘                         ▼                         ▼
             │                              ┌───────────────┐         ┌───────────────┐
             ▼                              │ Service A     │         │ Service B     │
┌─────────────────────────┐                 │ api.internal  │         │ web.internal  │
│ ECS Service A Tasks     │                 └───────────────┘         └───────────────┘
└─────────────────────────┘
```

### 1. Dedicated Application Load Balancers
In traditional ECS architectures, platform or service teams provision a dedicated Application Load Balancer (ALB), Target Group, Listener, and Security Groups for each microservice:
- **Pros**: Complete traffic isolation, dedicated LCU capacity, independent TLS certificate bindings, and isolated WAF rules.
- **Cons**: Substantial cost overhead (~US$16.00 to US$22.00 per month per service for the ALB base fee alone, plus public IPv4 charges of US$0.005/hr per AZ) and redundant infrastructure provisioning across microservice fleets.

### 2. Amazon ECS Gateway: Managed Ingress & Host-Based ALB Sharing
**Amazon ECS Gateway** introduces a managed ingress abstraction that centralizes network ingress policy at the account level while enabling microservices to share load balancing infrastructure automatically:
- **Separation of Platform and Application Responsibilities**:
  - **Platform Teams** create and configure an account-level `Gateway` defining organizational networking baselines: target VPC subnets, ingress security groups, IP address schemes (`ipv4`, `dualstack`), protocol (`HTTPS`), and maximum ALB count (`maxAlbCount`).
  - **Application Teams** opt their services into the gateway via `--gateway-connectors`, specifying the service port, health check path, matcher codes, and access filters (`PUBLIC` or `PRIVATE`).
- **Dynamic Infrastructure Lifecycle & Cost Optimization**:
  - **Zero Idle ALB Cost**: When an ECS Gateway is created with no services attached, `currentAlbCount` is **0**. ECS does not provision an underlying ALB until an associated service begins receiving traffic.
  - **Host-Based Routing Density**: Up to **25 ECS services share a single Application Load Balancer** using host-based routing. ECS automatically manages listener rules and target groups, provisioning additional ALBs only when service capacity limits are reached.
  - **Network Mode Requirement**: Services must use `awsvpc` network mode (supported across both AWS Fargate and ECS on EC2).

#### Gateway Lifecycle via the AWS CLI:
```bash
# 1. Create the account gateway (hostSharedAlb configuration)
aws ecs create-gateway \
  --name production-ingress-gateway \
  --infrastructure-role-arn arn:aws:iam::<account-id>:role/ecs-infra-role \
  --configuration '{"hostSharedAlb":{"networkConfiguration":{"subnets":["subnet-a","subnet-b"]},"scheme":"internet-facing"}}'

# 2. Associate the gateway with an ECS cluster (up to 5 gateways per cluster)
aws ecs associate-gateway-with-cluster \
  --gateway production-ingress-gateway \
  --cluster production-cluster

# 3. Connect a standard ECS service to the gateway
aws ecs create-service \
  --cluster production-cluster \
  --service-name orders-api \
  --task-definition orders-api:1 \
  --desired-count 2 \
  --launch-type FARGATE \
  --network-configuration "awsvpcConfiguration={subnets=[subnet-a,subnet-b],securityGroups=[sg-app]}" \
  --gateway-connectors '[{"portName":"http","healthCheck":{"healthCheckProtocol":"HTTP","healthCheckPath":"/healthz","matcher":{"httpCode":"200-299"}},"filters":{"accessTypes":["PUBLIC"]}}]'
```

### 3. ECS Express Mode (Express Gateway Services)
While standard ECS Gateway enables shared ingress across independently declared task definitions and clusters, **ECS Express Mode** packages task definitions, compute scheduling, ALB provisioning, and auto-scaling policies into a single turnkey command:
- **Underlying Mechanism**: Under the hood, Express Mode invokes the `create-express-gateway-service` API using the `AmazonECSInfrastructureRoleforExpressGatewayServices` AWS-managed role (`arn:aws:iam::aws:policy/service-role/AmazonECSInfrastructureRoleforExpressGatewayServices`).
- **Canary Deployments by Default**: Express Mode automatically configures a 5% canary deployment with a 3-minute evaluation alarm, mitigating deployment failure blast radius automatically without complex CodeDeploy configurations.
- **Hands-On Verification**: See the hands-on [ECS Express Mode deployment lab](/ecs/express-first-deployment/) for step-by-step rollout and automated teardown scripts.

### 4. Architectural Comparison: Ingress Options on Amazon ECS

| Feature | Dedicated ALB | ECS Gateway (`hostSharedAlb`) | ECS Express Mode | ECS Service Connect |
|---|---|---|---|---|
| **Primary Scope** | Single service public/private ingress | Multi-service shared public/private ingress | Turnkey single-service deployment | East-West internal service mesh |
| **ALB Density** | 1 ALB per service | Up to 25 services per ALB | 1 ALB per service (automated) | Zero load balancers (client-side proxy) |
| **Idle Cost** | Full ALB fee (~$16–$22/mo) | Zero ALB fee when 0 services attached | Full ALB fee while active (~$0.07/hr total) | Free (compute overhead only) |
| **Network Mode** | `awsvpc`, `bridge`, `host` | Strictly `awsvpc` | Abstracted managed `awsvpc` | `awsvpc`, `bridge`, `host` |
| **Routing Model** | Path, host, header, query string | Host-based unique service hostnames | Direct ALB DNS endpoint | Service discovery namespace (`app.cluster.local`) |
| **Management Effort** | Manual ALB, target group, listener rules | Automated ALB lifecycle managed by ECS | Fully automated single-command CLI | Automated Envoy sidecar configuration |

