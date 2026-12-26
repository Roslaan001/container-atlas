---
title: Design an ECS task definition and separate its IAM roles
description: Practise shaping a Fargate task definition and deciding which permissions belong to the task execution role and which belong to the application task role.
sidebar:
  order: 8
atlas:
  type: practice
  services: [ECS, Fargate, ECR]
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: beginner
  environment: conceptual
  competencies:
    - ecs.concepts.task-definition
    - ecs.security.iam-roles
  references:
    - title: Amazon ECS task definitions
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task_definitions.html
    - title: Amazon ECS task execution IAM role
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task_execution_IAM_role.html
    - title: Amazon ECS task IAM role
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task-iam-roles.html
  known_limitations:
    - This is a design exercise. It does not register a task definition or verify IAM policies in an AWS account.
  assessment:
    mode: practical
    objective: Draft an ECS Fargate task definition and explain the permissions each IAM role needs.
    task: |
      A small HTTP application listens on container port 8080, reads one configuration value, writes logs to CloudWatch Logs, and needs no AWS API access at runtime. Using the ECS task definition lesson, write a JSON task definition for one Fargate task and explain what the execution role and task role should be allowed to do.
    acceptance_criteria:
      - Select awsvpc networking and a valid Fargate CPU and memory combination from the current AWS documentation.
      - Include an image reference, container port, essential flag, and awslogs configuration with a Region, group, and stream prefix.
      - Assign image-pull and log-delivery permissions to the task execution role, not the application task role.
      - Leave the task role absent or minimally permissioned because this application makes no AWS API calls.
      - Keep environment-specific secrets out of the image and plain-text task definition environment values.
    evidence: configuration
    evaluation: self-assessed
---

## Work through the design

Read [Task definitions, tasks, services and clusters](/ecs/concepts/) and [ECS security and IAM](/ecs/security-iam/) first. Draft the task definition in a file such as `task-definition.json`; use a clearly labelled placeholder for the ECR image URI and IAM role ARNs. Do not paste live credentials or secret values into the file.

Review the JSON against the [task definition reference](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task_definition_parameters.html) and the Fargate compatibility requirements in the [Fargate developer guide](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/AWS_Fargate.html). A syntactically valid JSON document is not proof that AWS accepts the task definition or that its roles are least-privilege.

### Self-review

- Can you point to the exact fields that choose the image, port, task size, network mode, and log destination?
- Can you explain why ECS needs an execution role before the application starts, while the application receives only its separate task role?
- Can you identify what additional validation would be needed before registering and running this task definition in AWS?

This exercise is self-assessed. It does not register a task definition, evaluate the policy, or establish AWS deployment evidence.
