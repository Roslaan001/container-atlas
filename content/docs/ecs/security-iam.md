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

---

## 2. How Containers Consume Credentials: The Metadata Endpoint

In `awsvpc` mode, tasks cannot and should not use the host's EC2 Instance Metadata Service (IMDS) because that would allow any container to access credentials belonging to the host or neighbor containers.

Instead, Amazon ECS sets an environment variable inside every container:
```bash
AWS_CONTAINER_CREDENTIALS_RELATIVE_URI=/v2/credentials/a1b2c3d4-e5f6-7890-abcd-1234567890ef
```

The AWS SDK (Python `boto3`, Go SDK, Java AWS SDK, Node `@aws-sdk`) automatically detects this variable and requests temporary credentials from the link-local HTTP endpoint:
```text
http://169.254.170.2$AWS_CONTAINER_CREDENTIALS_RELATIVE_URI
```

### Direct Verification via curl inside a Task
When you query this endpoint from inside a running container:
```json
{
  "RoleArn": "arn:aws:iam::111122223333:role/atlas-ecs-lifecycle-task-role",
  "AccessKeyId": "ASIAIOSFODNN7EXAMPLE",
  "SecretAccessKey": "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
  "Token": "IQoJb3JpZ2luX2VjE...",
  "Expiration": "2026-11-23T14:30:00Z"
}
```

The ECS agent intercepts this link-local address using Linux `iptables` redirect rules and returns short-lived STS credentials tied exclusively to that specific task's `taskRoleArn`.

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
