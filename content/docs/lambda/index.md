---
title: Lambda container images
description: Running AWS Lambda functions from container images. What exists today, what we've measured, and what's coming.
sidebar:
  order: 0
  label: Overview
atlas:
  type: meta
  status: draft
  last_reviewed: 2026-11-20
  references:
    - title: Create a Lambda function using a container image
      url: https://docs.aws.amazon.com/lambda/latest/dg/images-create.html
    - title: Lambda quotas
      url: https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html
    - title: Best practices for working with AWS Lambda functions
      url: https://docs.aws.amazon.com/lambda/latest/dg/best-practices.html
---

The Lambda section is being written. The [roadmap](/roadmap/#lambda) shows every planned Lambda competency and which ones already have content.

## Available now

| Page | Type | Runs |
|---|---|---|
| [Lab: your first Lambda function from a container image](/lambda/container-first-function/) | Lab | Your AWS account, well under US$0.01 |
| [Works on my laptop: exec format error](/incidents/exec-format-error/) | Incident | Read-only, evidence from Lambda, Fargate and EKS |
| [Choosing an AWS container service](/architecture/choosing-a-service/) | Decision guide | Read-only |

## Facts we've checked

From the AWS documentation, checked on 2026-11-20:

- A container image for Lambda can be at most **10 GB** uncompressed, including all layers ([Lambda quotas](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html)).
- A function can run for at most **30 minutes** per invocation ([Lambda quotas](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html)).
- The image must target **one** architecture. Lambda doesn't support multi-architecture images ([container images](https://docs.aws.amazon.com/lambda/latest/dg/images-create.html)). We reproduced this.

## Coming next

- An incident on initialisation failures beyond architecture mismatches.
- Cold starts in more depth: memory size, `arm64` versus `x86_64`, and lazy imports, measured.

For everything else, the [Lambda best practices](https://docs.aws.amazon.com/lambda/latest/dg/best-practices.html) in the AWS documentation are the reference.
