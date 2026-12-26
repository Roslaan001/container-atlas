---
title: Hosted sandbox (beta)
description: A real AWS account for 60 minutes, free, to work through the ECS and Lambda sandbox labs without an AWS account of your own.
draft: true
sidebar:
  order: 0
  label: Overview
atlas:
  type: meta
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
---

The sandbox gives you a real AWS account for 60 minutes. It's free, you sign in with GitHub, and you don't need an AWS account or a card. When the hour is up, cleanup removes what you built. The account returns to the pool only after the cleanup check confirms it is empty; an account that fails the check is quarantined.

:::caution[Beta]
The sandbox is new. Limits may change, and it runs on a fixed monthly budget: if the budget runs out, it closes until the 1st. Please [report anything that doesn't work](https://github.com/Roslaan001/container-atlas/issues/new?template=problem-with-page.yml&title=Sandbox%3A%20).
:::

**[Start a sandbox session](https://s57ba0y18k.execute-api.eu-west-2.amazonaws.com/)**

## Labs

| Lab | What you'll build | Time |
|---|---|---|
| [Lab: a private web service on ECS, reached three ways](/sandbox/ecs-private-service/) | A Fargate service behind an internal load balancer, reached from CloudShell inside the VPC, through ECS Exec and port forwarding, and through a load balancer only you can reach | About 40 minutes |
| [Lab: a Lambda function from a container image](/sandbox/lambda-container/) | A function built from your own image, invoked directly and through a function URL that requires AWS sign-in | About 25 minutes |

Before running any commands that create resources, follow the credential check at the start of the lab and confirm that the AWS CLI is using the sandbox's `AtlasLearner-eu-west-2` role. Do not continue if it reports a different role or account.

## The rules

- **60 minutes per session**, no extensions. A countdown warns you at 10 and 5 minutes. Nothing is kept afterwards.
- **Up to 5 sessions every 30 days during the beta**, and at most 3 in a day, one at a time, with 10 minutes between sessions while your last account is cleaned. The sandbox as a whole starts a limited number of sessions each day, so the budget lasts the month.
- **Your GitHub account must be at least 90 days old.** This keeps out throwaway accounts.
- **Europe (London), eu-west-2, only**, and only the services the labs use: ECS, ECR, Lambda, CloudWatch, Elastic Load Balancing, CloudShell and ECS Exec.
- **Size limits:** ECS tasks can use up to 1 vCPU and 4 GB, with four running at a time (oversized tasks are stopped within 5 minutes); Lambda allows only the VPC-bound `atlas-sandbox-lab` function up to 1,024 MB and 60 seconds with concurrency clamped to 1 (non-compliant functions remain unapproved/throttled).

## How internet exposure is constrained

Resources are not open to general internet access. The labs use preconfigured security groups that you cannot change; an optional public load balancer accepts traffic only from the IP address recorded when the session starts. Lambda function URLs require AWS sign-in. These controls reduce public exposure while still letting you test common service access patterns.

You can still reach everything you build, in three ways:

| Way | How | Works for |
|---|---|---|
| **From inside the account** | CloudShell in the sandbox VPC, `aws lambda invoke`, signed function URL calls, ECS Exec | ECS and Lambda |
| **From your own machine** | Temporary CLI credentials from your session page: Session Manager port forwarding to `localhost` (ECS), or `aws lambda invoke` and SigV4-signed function URL calls (Lambda) | ECS and Lambda |
| **In your browser** | A public load balancer using the `atlas-alb-public` security group, which allows only the IP address you started the session from | ECS |

## What we store

Your GitHub user ID and login, when each session started and ended, and the IP address allowed through the public load balancer. Actions in the sandbox are recorded in AWS CloudTrail with your GitHub user ID. How the sandbox works, and its safeguards, are documented in the repository's `docs/adr/0004-hosted-sandbox.md`.
