---
title: "Amazon ECS security and IAM: Task roles, execution roles, and secret injection"
description: Master the security model of Amazon ECS. Distinguish the Task Execution Role, Task Role, and EC2 Instance Profile, verify the link-local container credentials endpoint, and safely inject secrets from Secrets Manager and SSM.
sidebar:
  order: 4
  label: "Security & IAM Roles"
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
    - ecs.security.iam-roles
    - ecs.concepts.architecture
  references:
    - title: Amazon ECS task execution IAM role
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task_execution_IAM_role.html
    - title: Amazon ECS task IAM role
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task-iam-roles.html
    - title: Passing secrets to Amazon ECS containers
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/specifying-sensitive-data.html
  known_limitations:
    - Focuses on IAM and runtime container isolation. Network firewalls, AWS WAF, and VPC private endpoints are addressed in companion networking practices.
---

A frequent security failure in container environments is granting broad host-level permissions to containerized workloads or conflating the roles used to launch containers with the roles used by running code.

Amazon ECS provides fine-grained, least-privilege security by strictly separating **infrastructure bootstrap permissions** from **application runtime credentials**.

---

## 1. The Three Roles of Amazon ECS

Every production ECS architecture involves up to three distinct IAM roles:

```text
┌────────────────────────────────────────────────────────────────────────┐
│                        1. Task Execution Role                          │
│               arn:aws:iam::...:role/ecsTaskExecutionRole               │
│                                                                        │
│  Assumed by: Amazon ECS Agent / Control Plane                          │
│  When: BEFORE the container starts                                     │
│  Actions:                                                              │
│    • ecr:GetAuthorizationToken, ecr:BatchGetImage                      │
│    • logs:CreateLogStream, logs:PutLogEvents                           │
│    • secretsmanager:GetSecretValue, ssm:GetParameters                  │
│    • kms:Decrypt (for customer-managed KMS keys)                       │
└────────────────────────────────────────────────────────────────────────┘

┌────────────────────────────────────────────────────────────────────────┐
│                          2. Task IAM Role                              │
│                 arn:aws:iam::...:role/orders-api-role                  │
│                                                                        │
│  Assumed by: Your Application Code inside the container               │
│  When: WHILE the container is running                                  │
│  Actions:                                                              │
│    • s3:GetObject, s3:PutObject                                        │
│    • dynamodb:Query, dynamodb:UpdateItem                               │
│    • sqs:SendMessage, sqs:ReceiveMessage                               │
└────────────────────────────────────────────────────────────────────────┘

┌────────────────────────────────────────────────────────────────────────┐
│                    3. EC2 Container Instance Profile                   │
│                 arn:aws:iam::...:role/ecsInstanceRole                  │
│                                                                        │
│  Assumed by: The EC2 Host Instance (EC2 launch type only)             │
│  When: During instance boot & continuous host agent operation           │
│  Actions:                                                              │
│    • ecs:RegisterContainerInstance                                     │
│    • ecs:DeregisterContainerInstance                                   │
│    • ecs:Poll, ecs:DiscoverPollEndpoint                                │
└────────────────────────────────────────────────────────────────────────┘
```

### The Difference in Practice

| Feature | Task Execution Role (`executionRoleArn`) | Task Role (`taskRoleArn`) | EC2 Instance Role |
|---|---|---|---|
| **Primary Consumer** | ECS Agent / Fargate Infrastructure | Application Code inside container | EC2 host OS / `ecs-agent` daemon |
| **Relevant Launch Types** | Fargate and EC2 | Fargate and EC2 | EC2 only (Fargate has no instance role) |
| **Credential Delivery** | Internal AWS control plane calls | Injected link-local credentials endpoint | EC2 Instance Metadata Service (IMDSv2) |
| **Typical Policy** | `AmazonECSTaskExecutionRolePolicy` | Application-specific least-privilege policies | `AmazonEC2ContainerServiceforEC2Role` |
| **Failure Mode** | Container fails to launch (`CannotPullContainerError`, `ResourceInitializationError`) | Application gets HTTP 403 `AccessDenied` when calling AWS APIs | EC2 instance fails to join the ECS cluster |

### Why Application Code Must Never Receive Execution-Role Permissions
A common anti-pattern is assigning the same IAM role to both `executionRoleArn` and `taskRoleArn`. This violates least privilege:
- **Task Execution Role permissions** include reading secrets from Secrets Manager/SSM, decrypting KMS keys used for configuration, and pulling container layers from ECR.
- If an application container receives execution-role credentials via its Task Role, a Server-Side Request Forgery (SSRF) or remote code execution vulnerability allows an attacker to dump all database credentials, pull private container images, or decrypt cluster secrets.
- **Rule**: Application code must only receive permissions directly required for runtime execution (e.g., `s3:GetObject` on a specific bucket or `dynamodb:PutItem` on a specific table).

---

## 2. How Containers Consume Credentials: The Metadata Endpoint

How container code obtains AWS credentials differs fundamentally between **AWS Fargate** and **ECS on EC2**:

### A. AWS Fargate Isolation Model
- **Single-Tenant MicroVM**: On Fargate, every task executes in its own dedicated Firecracker MicroVM. There is no shared host OS, no neighbor containers from other services or tenants, and no host EC2 instance role.
- **No IMDS Available**: The traditional EC2 Instance Metadata Service (`169.254.169.254`) is not accessible inside Fargate tasks. Requests to `169.254.169.254` simply drop or time out.
- **Credential Endpoint**: Fargate’s hypervisor directly provides credentials via the link-local container credentials endpoint:
  ```text
  http://169.254.170.2$AWS_CONTAINER_CREDENTIALS_RELATIVE_URI
  ```

### B. ECS on EC2 Isolation Model & The IMDS Exposure Risk
On EC2, multiple tasks from different services, applications, and security boundaries can be co-located on the same underlying EC2 instance. This introduces serious security considerations:

```text
┌────────────────────────────────────────────────────────────────────────┐
│                        EC2 Container Instance                          │
│                                                                        │
│   ┌────────────────────────────────────────────────────────────────┐   │
│   │                      Host Operating System                     │   │
│   │  • IMDSv2 Endpoint: http://169.254.169.254                     │   │
│   │  • Assumes: EC2 Instance Profile (ecsInstanceRole)             │   │
│   │  • ecs-agent daemon running on host network                    │   │
│   └────────────────────────────────┬───────────────────────────────┘   │
│                                    │                                   │
│              iptables redirect     │                                   │
│              169.254.170.2:80 ─────┼────────┐                          │
│                                    │        │                          │
│     ┌──────────────────────────────┴──┐   ┌─▼────────────────────────┐ │
│     │   Container A (Service: Web)    │   │ Container B (Service: Db)│ │
│     │   taskRole: web-app-role        │   │ taskRole: db-migrator    │ │
│     │   Retrieves own STS credentials │   │ Retrieves own STS creds  │ │
│     └─────────────────────────────────┘   └──────────────────────────┘ │
└────────────────────────────────────────────────────────────────────────┘
```

1. **How `169.254.170.2` Works on EC2**:
   - The Amazon ECS Agent manages host Linux `iptables` NAT rules that redirect traffic destined for `169.254.170.2:80` to the agent's internal listener port (`51678`).
   - The ECS agent inspects the request URI (`$AWS_CONTAINER_CREDENTIALS_RELATIVE_URI`), extracts the unique caller token assigned to that specific container, and calls STS `AssumeRole` to return credentials matching that task's `taskRoleArn`.
2. **The EC2 Instance Metadata Exposure Risk (`169.254.169.254`)**:
   - If a container on EC2 uses `bridge` or `host` network mode, it can reach the host's IMDS endpoint (`169.254.169.254`) unless explicitly blocked.
   - If IMDSv1 is active or if IMDSv2 allows a hop limit $> 1$, a compromised container can request security credentials for the host's `ecsInstanceRole`.
   - The `ecsInstanceRole` allows registering container instances, polling ECS control plane commands, and modifying cluster state. In multi-tenant environments, this allows lateral movement across co-located tasks.

### Host Hardening Controls for ECS on EC2

To protect co-located workloads on EC2 from IMDS credential theft:

1. **Enforce IMDSv2 with Hop Limit 1**:
   Configure the EC2 Launch Template to require session tokens and set `http-put-response-hop-limit` to `1`:
   ```bash
   aws ec2 modify-instance-metadata-options \
     --instance-id i-1234567890abcdef0 \
     --http-tokens required \
     --http-put-response-hop-limit 1 \
     --http-endpoint enabled
   ```
   *Why this works*: Container traffic running over a bridge (`docker0`) or veth pair represents an extra network hop. With `hop_limit = 1`, the IMDS token response packet's TTL expires at the bridge and never reaches the container, effectively blocking container access to host IMDS while leaving host processes functional.
2. **Block IMDS for `awsvpc` Tasks**:
   If using `awsvpc` mode on EC2, set the ECS agent configuration variable in `/etc/ecs/ecs.config`:
   ```ini
   ECS_AWSVPC_BLOCK_IMDS=true
   ```
   This injects iptables rules on each task ENI to drop all packets to `169.254.169.254/32`.

### Direct Verification via curl inside a Task
When application code or an operator queries the container credentials endpoint:
```bash
curl -s "http://169.254.170.2${AWS_CONTAINER_CREDENTIALS_RELATIVE_URI}"
```
Output returned from the ECS metadata endpoint (sensitive tokens masked):
```json
{
  "RoleArn": "arn:aws:iam::111122223333:role/atlas-ecs-lifecycle-task-role",
  "AccessKeyId": "ASIAIOSFODNN7EXAMPLE",
  "SecretAccessKey": "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
  "Token": "IQoJb3JpZ2luX2VjEEXAMPLETOKEN...",
  "Expiration": "2026-11-23T14:30:00Z"
}
```

---

## 3. Secure Secret Injection: Secrets Manager & SSM Parameter Store

Never store secrets in container images or plain-text `environment` variables in task definitions. Plain-text environment variables are visible in the AWS console, in `aws ecs describe-tasks` CLI responses, and to anyone with `ecs:DescribeTaskDefinition` permissions.

Instead, reference secrets using the `secrets` array in the container definition. The ECS Agent retrieves them at launch and injects them as environment variables into the container process.

### Declarative Secret Configuration
```json
{
  "name": "api",
  "image": "111122223333.dkr.ecr.eu-west-2.amazonaws.com/api:v1.2",
  "essential": true,
  "secrets": [
    {
      "name": "DATABASE_PASSWORD",
      "valueFrom": "arn:aws:secretsmanager:eu-west-2:111122223333:secret:production/db-pass-A1b2C3"
    },
    {
      "name": "API_KEY",
      "valueFrom": "arn:aws:ssm:eu-west-2:111122223333:parameter/production/stripe/api_key"
    }
  ]
}
```

### Required Permissions for Secret Injection
The **Task Execution Role** (not the Task Role) must have permissions to read the secret:
```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "secretsmanager:GetSecretValue",
        "ssm:GetParameters"
      ],
      "Resource": [
        "arn:aws:secretsmanager:eu-west-2:111122223333:secret:production/db-pass-*",
        "arn:aws:ssm:eu-west-2:111122223333:parameter/production/stripe/*"
      ]
    },
    {
      "Effect": "Allow",
      "Action": "kms:Decrypt",
      "Resource": "arn:aws:kms:eu-west-2:111122223333:key/my-custom-cmk-id"
    }
  ]
}
```

> [!IMPORTANT]
> **Secret Rotation Behavior**:
> Secret injection happens **only once at container start**. If you rotate a secret in Secrets Manager, running tasks do not automatically see the new value. To roll out the new secret, trigger a new deployment on the ECS service (`aws ecs update-service --cluster my-cluster --service my-service --force-new-deployment`).

---

## 4. Runtime Hardening Checklist

| Security Control | Task Definition Setting | Impact / Protection |
|---|---|---|
| **Non-Root Execution** | `"user": "10001:10001"` | Prevents container breakout exploits by running processes with an unprivileged UID/GID. |
| **Read-Only Root Filesystem** | `"readonlyRootFilesystem": true` | Prevents attackers from modifying binaries, injecting malware, or altering system libraries. Use `tmpfs` mounts for temporary scratch space (`/tmp`). |
| **Drop Linux Capabilities** | `"linuxParameters": { "capabilities": { "drop": ["ALL"], "add": ["NET_BIND_SERVICE"] } }` | Strips all kernel capabilities except what the binary explicitly needs. |
| **Block IMDS on EC2** | `http_tokens: required`, `http_put_response_hop_limit: 1` | Blocks containers running on EC2 from accessing the host's EC2 metadata service when using bridge mode. |
