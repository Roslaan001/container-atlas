---
title: Prepare and follow your first AWS Batch job
description: Learn how an AWS Batch job definition, queue, and compute environment work together before running a container job.
sidebar:
  order: 2
  label: "First job: concepts"
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: beginner
  environment: conceptual
  services: [Batch, Fargate]
  competencies:
    - batch.deploy.first-job
  references:
    - title: AWS Batch jobs
      url: https://docs.aws.amazon.com/batch/latest/userguide/jobs.html
    - title: Job definitions in AWS Batch
      url: https://docs.aws.amazon.com/batch/latest/userguide/job_definitions.html
    - title: Job queues in AWS Batch
      url: https://docs.aws.amazon.com/batch/latest/userguide/job_queues.html
    - title: AWS Batch job states
      url: https://docs.aws.amazon.com/batch/latest/userguide/job_states.html
  known_limitations:
    - Conceptual primer reviewed against AWS Batch documentation with no commands executed on this page; hands-on AWS execution is in the linked first-job lab.
---

AWS Batch runs finite container work. You describe how a job should run, place it in a queue, and let Batch find suitable capacity. The job ends when its main process finishes; Batch records the outcome and can retry failures according to the job definition.

## The three objects to connect

| Object | What it controls | Questions to answer |
|---|---|---|
| **Job definition** | Image, command, CPU and memory requirements, environment, role, retries, and logs | Can the image run on the selected compute type? Does the command do finite work and exit? |
| **Job queue** | Priority and the compute environments that can serve the job | Which queue should receive this work, and which environments are enabled and ordered? |
| **Compute environment** | Where Batch can obtain capacity, such as Fargate or EC2 | Can the environment meet the job's resource requirements and network needs? |

The queue is the connection between a submitted job and capacity. A job can be accepted but remain `RUNNABLE` when no enabled environment can place it. That state is different from `STARTING`, when Batch is preparing an execution, and `RUNNING`, when the container process has begun.

## Plan a small run

Before submitting a first job, choose an image available to the compute environment, set only the CPU and memory the workload needs, and decide where its logs will go. Confirm the job role (`jobRoleArn`) and execution role responsibilities for the selected compute type, and use a queue connected to an enabled compute environment.

A minimal job flow is:

1. Register a job definition that names the image and its resource requirements.
2. Submit one job to a queue.
3. Follow the job through `SUBMITTED`, `PENDING` (when dependencies apply), `RUNNABLE`, `STARTING`, and `RUNNING` to a terminal state (`SUCCEEDED` or `FAILED`).
4. Inspect the exit code and CloudWatch log stream to distinguish a successful run from a container failure.
5. Disable and detach the temporary job queue and compute environment before deleting them and related resources when the exercise is complete; verify cleanup after managed resources have had time to disappear.

The [first AWS Batch lab](/batch/first-job/) walks through that flow on Fargate and includes cleanup. The [Batch architecture guide](/batch/architecture/) explains scheduling and the full job state machine.
