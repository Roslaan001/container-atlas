---
title: AWS Batch
description: Running containerised batch jobs with AWS Batch. This section is planned; here is what already exists and what is coming.
sidebar:
  order: 0
  label: Overview (planned)
atlas:
  type: meta
  status: draft
  last_reviewed: 2026-11-20
  references:
    - title: What is AWS Batch?
      url: https://docs.aws.amazon.com/batch/latest/userguide/what-is-batch.html
    - title: Best practices for AWS Batch
      url: https://docs.aws.amazon.com/batch/latest/userguide/best-practices.html
    - title: AWS Batch pricing
      url: https://aws.amazon.com/batch/pricing/
---

:::note[Planned section]
There's no AWS Batch lesson or lab yet. The [roadmap](/roadmap/#batch) lists the planned Batch competencies, marked "No content yet" until they're written and tested.
:::

## Already on the site

- [Choosing an AWS container service](/architecture/choosing-a-service/) explains when Batch fits: jobs that run to completion, queues, retries, and GPU work.
- [It keeps restarting](/incidents/container-exits-immediately/) shows why a job that finishes doesn't belong in an ECS service or a Kubernetes Deployment.

## Facts we've checked

- There is **no additional charge** for AWS Batch. You pay for the compute and other AWS resources your jobs use ([AWS Batch pricing](https://aws.amazon.com/batch/pricing/), checked 2026-11-19).

## Coming next

1. A lab: run a first container job on Fargate through AWS Batch, read its status and logs, and clean up.
2. An incident: jobs stuck in `RUNNABLE`.

Until then, the [AWS Batch best practices](https://docs.aws.amazon.com/batch/latest/userguide/best-practices.html) in the AWS documentation are the reference.
