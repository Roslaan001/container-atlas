---
title: "Amazon ECS networking: awsvpc, bridge, host, and Service Discovery"
description: A comprehensive deep dive into Amazon ECS network modes. How awsvpc allocates ENIs and security groups to tasks, dynamic port mapping in bridge mode, private service discovery with AWS Cloud Map, and troubleshooting container connectivity.
sidebar:
  order: 3
  label: "Networking & Service Discovery"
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
    - ecs.networking.modes
    - ecs.concepts.architecture
  references:
    - title: Amazon ECS task networking
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task-networking.html
    - title: AWS Cloud Map service discovery with Amazon ECS
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/service-discovery.html
    - title: Service Connect for Amazon ECS
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/service-connect.html
  known_limitations:
    - Evaluates container networking for Fargate and EC2 launch types. Service Connect sidecar proxy memory overhead and VPC Lattice mesh controllers are addressed in advanced routing guides.
---

Networking in Amazon ECS defines how containers communicate with the outside world, how they discover each other across microservices, and how security boundaries are enforced.

Choosing the right **network mode** in your task definition dictates whether tasks share the host's network namespace or behave like independent EC2 instances with their own VPC Elastic Network Interfaces (ENIs).

---

## 1. The Four ECS Network Modes

Every ECS task definition must declare a `networkMode`. On AWS Fargate, only `awsvpc` is supported. On ECS on EC2, you can choose between four modes:

```text
1. awsvpc Mode (Dedicated Task ENI)
   ┌───────────────────────────────────────────────┐
   │ Host EC2 Instance or Fargate MicroVM          │
   │                                               │
   │  ┌──────────────────────┐                     │
   │  │ Task A               │                     │
   │  │  ┌────────┐          │                     │
   │  │  │Container│         │                     │
   │  │  └────┬───┘          │                     │
   │  │       ▼              │                     │
   │  │   eth0 (10.0.1.25)   │◄──── Dedicated ENI  │
   │  └──────────────────────┘      (Its own SG)   │
   └───────────────────────────────────────────────┘

2. bridge Mode (Docker Bridge + Dynamic Ports)
   ┌───────────────────────────────────────────────┐
   │ Host EC2 Instance (10.0.1.50)                 │
   │                                               │
   │  eth0 (Host Port: 32768) ──► docker0 ──► (80) │
   │  Task 1 Container                             │
   │                                               │
   │  eth0 (Host Port: 32769) ──► docker0 ──► (80) │
   │  Task 2 Container                             │
   └───────────────────────────────────────────────┘

3. host Mode (Direct Network Stack)
   ┌───────────────────────────────────────────────┐
   │ Host EC2 Instance (10.0.1.50)                 │
   │                                               │
   │  Task Container binds directly to host:8080   │
   │  (No NAT, lowest latency, port conflicts)     │
   └───────────────────────────────────────────────┘
```

### Comparison Matrix

| Network Mode | Supported Compute | IP Address Assigned | Port Mapping | Security Group Scope | Performance Overhead |
|---|---|---|---|---|---|
| **`awsvpc`** | Fargate & EC2 | Unique VPC private IP per task | Container port == Host port | **Per-task level** | Minimal (native VPC routing) |
| **`bridge`** | EC2 only | Internal Docker IP (`172.17.x.x`) | Host port to container port (Dynamic) | **Host-instance level** | Moderate (iptables NAT overhead) |
| **`host`** | EC2 & Anywhere | Host EC2 instance IP | Direct binding to host port | **Host-instance level** | Zero (direct socket binding) |
| **`none`** | EC2 only | Loopback interface (`127.0.0.1`) | None | None | None (isolated container) |

---

## 2. Deep Dive: `awsvpc` Mode

In `awsvpc` mode, Amazon ECS attaches a dedicated Elastic Network Interface (ENI) to every task. This provides true first-class VPC citizenship:

1. **Dedicated Security Groups**: You can assign granular, least-privilege security groups directly to a task. For example, an `orders-service` task can have a security group that allows inbound traffic *only* from the `frontend-alb` security group, completely isolated from other tasks running on the same EC2 instance.
2. **Simplified Port Allocation**: Because every task has its own IP, multiple tasks can bind to standard ports (e.g. port 80 or 443) on the same host without port collision.
3. **Observability**: VPC Flow Logs capture traffic per task IP, enabling forensic network auditing.

### Declarative Task Definition Configuration
```json
{
  "family": "checkout-api",
  "networkMode": "awsvpc",
  "requiresCompatibilities": ["FARGATE", "EC2"],
  "cpu": "512",
  "memory": "1024",
  "containerDefinitions": [
    {
      "name": "web",
      "image": "public.ecr.aws/docker/library/nginx:alpine",
      "essential": true,
      "portMappings": [
        {
          "containerPort": 80,
          "hostPort": 80,
          "protocol": "tcp"
        }
      ]
    }
  ]
}
```

### ENI Trunking on EC2
Standard EC2 instance types enforce strict hardware limits on how many ENIs can be attached (e.g., an `m5.large` typically supports only 3 ENIs). If each task requires an ENI, an `m5.large` could only host 2 tasks (since the host needs 1 ENI).
- **ENI Trunking**: For supported instance types, the ECS Container Agent can attach a "trunk" network interface, enabling up to **hundreds of task ENIs** per EC2 host. Enable this by setting `ECS_ENABLE_TASK_ENI_TRUNKING=true` in `/etc/ecs/ecs.config`.

---

## 3. Deep Dive: `bridge` Mode and Dynamic Port Mapping

Before `awsvpc`, container orchestration on EC2 relied on Docker's default bridge network (`docker0`).

### The Dynamic Port Mapping Pattern
If you run two tasks of the same web service on one EC2 instance, they cannot both bind to host port 80. To solve this, you set `hostPort: 0` in the task definition:

```json
{
  "containerPort": 8080,
  "hostPort": 0
}
```

1. When the container starts, the Docker daemon assigns a random ephemeral port from the host range (`32768–65535`, or Amazon Linux's `49153–65535`).
2. The ECS Agent inspects the allocated port (e.g. `49201`).
3. ECS registers the EC2 instance's IP and the dynamic port (`10.0.1.50:49201`) directly into the ALB Target Group.

> [!WARNING]
> **Drawbacks of Bridge Mode**:
> - Security groups apply to the entire EC2 host, requiring you to open the entire ephemeral port range (`32768–65535`) from the ALB security group to the EC2 security group.
> - Docker iptables NAT routing introduces measurable CPU and latency overhead under heavy packet rates.

---

## 4. Service-to-Service Communication and AWS Cloud Map

When microservices in an ECS cluster need to call each other (e.g. `web` calling `inventory`), you avoid hardcoding IP addresses or routing internal traffic through public load balancers by using **AWS Cloud Map Service Discovery**.

```text
┌─────────────────┐       1. DNS Query: inventory.production.local
│   Task "web"    ├──────────────────────────────────────────────┐
└────────┬────────┘                                              │
         │                                                       ▼
         │                                            ┌─────────────────────┐
         │                                            │ Amazon Route 53     │
         │                                            │ Private DNS (Cloud  │
         │                                            │ Map Namespace)      │
         │                                            └──────────┬──────────┘
         │                                                       │
         │ 2. Returns Task IP: 10.0.2.45                         │
         │◄──────────────────────────────────────────────────────┘
         │
         ▼ 3. Direct HTTP call to 10.0.2.45:8080
┌─────────────────┐
│Task "inventory" │
└─────────────────┘
```

### How Service Discovery Works in ECS:
1. You create an AWS Cloud Map private DNS namespace (e.g. `production.local`) bound to your VPC.
2. When creating the ECS Service, you attach a `serviceRegistries` block:
   ```yaml
   ServiceRegistries:
     - RegistryArn: !GetAtt CloudMapDiscoveryService.Arn
       ContainerName: inventory
       ContainerPort: 8080
   ```
3. Whenever a task transitions to `RUNNING`, ECS automatically calls CloudMap's `RegisterInstance` API, creating a Route 53 `A` record pointing to the task's private IP.
4. When the task stops, ECS deregisters the instance from Route 53.

### DNS Records: A Records vs. SRV Records
- **`A` Records**: Used when tasks run in `awsvpc` mode with predictable container ports. Route 53 returns a round-robin list of task IP addresses.
- **`SRV` Records**: Required when using `bridge` mode with dynamic port mapping. The `SRV` record returns both the IP and the dynamically assigned host port (`_http._tcp.inventory.production.local`).

---

## 5. Integrating with Application and Network Load Balancers

When exposing ECS services to end users or API clients:

### Target Types: `ip` vs. `instance`
- **`target_type = "ip"`**: The load balancer routes traffic directly from the ALB ENI to the task's private VPC IP.
  - **Mandatory for Fargate**.
  - **Zero extra hops**: Bypasses the EC2 host network stack.
  - Preserves client IP addresses in `X-Forwarded-For`.
- **`target_type = "instance"`**: The load balancer routes to the EC2 instance ID and host port.
  - Used for EC2 `bridge` mode.

### Deregistration Delay & Graceful Draining
When the ECS service scheduler initiates a deployment or scales in, it must avoid terminating tasks that are actively processing in-flight client requests:
1. ECS signals the ALB target group to transition the target to `DRAINING`.
2. The ALB stops routing new connections to the target.
3. The ALB waits for `deregistration_delay.timeout_seconds` (default: 300s; recommended for web APIs: **10–30s**) for existing connections to complete.
4. Only after deregistration finishes does ECS send `SIGTERM` to the container.

---

## 6. Connectivity Troubleshooting Checklist

| Symptom | Root Cause | Remediation |
|---|---|---|
| **Fargate task stuck in `PENDING` -> `STOPPED` with `CannotPullContainerError`** | Task launched in a private subnet without a NAT Gateway or VPC Endpoints for ECR / S3. | Ensure private subnets have a route to a NAT Gateway (`0.0.0.0/0 -> nat-xxx`), or configure VPC Endpoints for `ecr.api`, `ecr.dkr`, and an S3 Gateway Endpoint. |
| **ALB Target Group reports `504 Gateway Timeout` or `Unhealthy: Request timed out`** | The Task Security Group does not allow inbound TCP on container port from the ALB Security Group. | Update the Task Security Group Ingress rule: allow TCP on the container port with source set to `sg-alb` (referencing the ALB security group ID). |
| **Application starts but ALB health check fails with `Connection Refused`** | The container process is bound to `localhost` / `127.0.0.1` instead of `0.0.0.0`. | Reconfigure the application server (e.g. Node, Python, Go) to listen on `0.0.0.0` so external traffic on the task ENI is accepted. |
| **Cloud Map DNS resolves to old task IP** | DNS TTL caching or task crashed without graceful deregistration. | Set Cloud Map DNS TTL to 5–10 seconds; ensure ECS container health checks trigger timely task replacement. |
