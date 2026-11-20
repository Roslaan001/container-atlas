---
title: AWS Batch
description: Running containerised batch jobs with AWS Batch. What exists today, what we've measured, and what's coming.
sidebar:
  order: 0
  label: Overview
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

The AWS Batch section is being written. The [roadmap](/roadmap/#batch) shows every planned Batch competency and which ones already have content.

## Available now

| Page | Type | Runs |
|---|---|---|
| [Lab: your first AWS Batch jobs on Fargate](/batch/first-job/) | Lab | Your AWS account, well under US$0.01 |
| [Choosing an AWS container service](/architecture/choosing-a-service/) | Decision guide | Read-only |
| [The overnight queue that never moved](/incidents/batch-stuck-runnable/) | Incident (draft) | Read-only; evidence from AWS |
| [It keeps restarting](/incidents/container-exits-immediately/) | Incident | Why a job that finishes doesn't belong in an ECS service or a Kubernetes Deployment |

## Facts we've checked

- There is **no additional charge** for AWS Batch. You pay for the compute and other AWS resources your jobs use ([AWS Batch pricing](https://aws.amazon.com/batch/pricing/), checked 2026-11-19).

## Coming next

- A deliberate reproduction of the stuck-in-`RUNNABLE` evidence, so the incident can move beyond draft.

Meanwhile, the [AWS Batch best practices](https://docs.aws.amazon.com/batch/latest/userguide/best-practices.html) in the AWS documentation are the reference.
