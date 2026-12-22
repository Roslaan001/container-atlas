---
title: Give containers secrets without baking them in
description: Pass secrets to ECS tasks from AWS Secrets Manager and Parameter Store. Which role needs which permission, where the value does and doesn't appear, and what a running task sees when the secret changes, measured on Fargate.
sidebar:
  order: 1
  label: Secrets for containers
atlas:
  type: lesson
  status: aws-verified
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-20
  level: intermediate
  environment: aws
  aws_region: eu-west-2
  tested_with:
    - Amazon ECS on AWS Fargate, 0.25 vCPU / 512 MiB tasks, python:3.13-alpine
    - One AWS Secrets Manager secret and one Systems Manager Parameter Store SecureString (default key)
    - AWS CLI 2.41.2
  competencies:
    - security.secrets.inject
    - security.iam.workload-roles
  references:
    - title: Pass sensitive data to an Amazon ECS container
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/specifying-sensitive-data.html
    - title: Amazon ECS task execution IAM role
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task_execution_IAM_role.html
    - title: Amazon ECS task definition parameters (secrets, environment)
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task_definition_parameters.html
    - title: AWS Secrets Manager pricing
      url: https://aws.amazon.com/secrets-manager/pricing/
    - title: AWS Systems Manager pricing (Parameter Store)
      url: https://aws.amazon.com/systems-manager/pricing/
  known_limitations:
    - Measured twice on Fargate in eu-west-2, on 2026-11-20 and 2026-11-21, with the same results (evidence/ecs-secrets-nonroot in the repository). The secret values were random and are never printed; the container prints only a short fingerprint of each.
    - 'The main runs used AWS managed keys. A separate run on 2026-11-21 used a customer managed KMS key (evidence/ecs-secrets-nonroot/cmk.sh): without kms:Decrypt on the key, the task stopped with ResourceInitializationError and "AccessDeniedException: Access to KMS is not allowed"; with it, the task received the secret.'
  practice_rubric:
    mode: practical
    objective: Prove that ECS retrieves a secret through a narrowly scoped execution role without placing the value in the image or task definition.
    task: |
      In an AWS sandbox, run the repository's ECS secrets reproduction exercise from evidence/ecs-secrets-nonroot/reproduce-ecs.sh. Inspect the task definition, execution-role policy, task result and redacted application output. Compare the denied and permitted secret retrieval paths, then explain how rotation affects a running task. Never print, copy or submit the secret value.
    acceptance_criteria:
      - Show that the task definition contains secret references and not secret values.
      - Identify the execution role and the exact secret or parameter actions and resource scope it needs.
      - Distinguish a startup retrieval failure from an application task-role authorization failure.
      - Demonstrate secret rotation using fingerprints or length only, with no value in logs or submitted evidence.
      - Run the exercise cleanup and verify its stack, secrets, parameter, and task definitions are removed; retain the documented recovery steps for interruption.
    evidence: command-output
    evaluation: self-assessed
---

A password in an image is visible to everyone who can pull the image. A password in a task definition's `environment` is visible to everyone who can read the task definition. ECS has a better way: the task definition holds a **reference**, and ECS fetches the value when the task starts.

AWS's own advice: "We do not recommend using plaintext environment variables for sensitive information, such as credential data" ([task definition parameters](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task_definition_parameters.html)).

## How it works

```json title="Part of the container definition"
"secrets": [
  { "name": "DB_PASSWORD", "valueFrom": "arn:aws:secretsmanager:eu-west-2:111122223333:secret:atlas-evidence/db-password-ZLhJKP" },
  { "name": "API_URL",     "valueFrom": "arn:aws:ssm:eu-west-2:111122223333:parameter/atlas-evidence/api-url" }
]
```

When the task starts, the ECS agent uses the **task execution role** to read each value, then gives it to the container as an environment variable with the `name` you chose. The container's code just reads `DB_PASSWORD`.

## Which role needs the permission

We ran the same task with two execution roles. The first had only the AWS managed `AmazonECSTaskExecutionRolePolicy`, which is enough to pull images and write logs:

```text
stopCode:      TaskFailedToStart
stoppedReason: ResourceInitializationError: unable to pull secrets or registry auth: execution resource retrieval failed:
               unable to retrieve secret from asm: … api error AccessDeniedException: User: …assumed-role/…BasicExecutionRole…
               is not authorized to perform: secretsmanager:GetSecretValue on resource: …secret:atlas-evidence/db-password-ZLhJKP
               because no identity-based policy allows the secretsmanager:GetSecretValue action
```

The managed policy **doesn't** include secret access. The second role added exactly this, for exactly one secret and one parameter, and the task started:

```yaml
- { Effect: Allow, Action: secretsmanager:GetSecretValue, Resource: <the secret's ARN> }
- { Effect: Allow, Action: ssm:GetParameters,             Resource: <the parameter's ARN> }
```

Note **which** role it is. The **execution role** fetches secrets for ECS before your code runs. The **task role** is what your code itself can call. Putting secret permissions on the task role doesn't help, and putting broad permissions on the execution role gives every task that uses it access to every secret.

## Where the value does and doesn't appear

| Place | What we found |
|---|---|
| The image | Nothing. The image is the public `python:3.13-alpine` |
| The task definition | Only the ARNs, as above |
| `aws ecs describe-tasks` output | The secret's value appeared **0 times** |
| Inside the container | `DB_PASSWORD set=True length=32` |

Anyone who can run a shell in the container, or whose code logs its environment, can still see the value. Secrets in environment variables are kept out of images and task definitions, not out of the process.

## What a running task sees when the secret changes

We changed the secret 30 seconds after a task started, and the task printed a fingerprint of the value every 10 seconds:

```text title="The task that was already running"
DB_PASSWORD set=True length=32 sha256-prefix=e32e06e8      ← all 15 lines, before and after the change
```

```text title="A new task, started after the change"
DB_PASSWORD set=True length=32 sha256-prefix=b31c402f
```

**A running task keeps the value it started with.** The documentation says the same: "If your secret changes, you must force a new deployment or launch a new task to retrieve the latest secret value" ([sensitive data](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/specifying-sensitive-data.html)). Plan rotation as a deployment.

## Secrets Manager or Parameter Store?

| | Secrets Manager | Parameter Store, standard parameters |
|---|---|---|
| Price | US$0.40 per secret per month, plus US$0.05 per 10,000 API calls | No additional charge (standard throughput) |
| Built-in rotation | Yes | No |
| Permission ECS needs | `secretsmanager:GetSecretValue` | `ssm:GetParameters` |

Prices from the [Secrets Manager](https://aws.amazon.com/secrets-manager/pricing/) and [Systems Manager](https://aws.amazon.com/systems-manager/pricing/) pricing pages, 2026-11-20. Both worked the same way in our test.

## Checklist

- Secrets go in `secrets`, never in `environment` or the image.
- The **execution role** gets `GetSecretValue` or `GetParameters` on **those secrets only**, not `*`.
- Rotating a secret means **redeploying** the service.
- Don't log the environment.
