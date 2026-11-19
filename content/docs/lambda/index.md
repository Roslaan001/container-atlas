---
title: Lambda container images
description: Running AWS Lambda functions from container images. This section is planned; here is what already exists and what is coming.
sidebar:
  order: 0
  label: Overview (planned)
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

:::note[Planned section]
There's no Lambda lesson or lab yet. The [roadmap](/roadmap/#lambda) lists the planned Lambda competencies, marked "No content yet" until they're written and tested.
:::

## Already on the site

- [Works on my laptop: exec format error](/incidents/exec-format-error/) includes Lambda evidence reproduced in AWS. An `arm64` image on an `x86_64` function deployed successfully and then failed every invocation with `Runtime.InvalidEntrypoint`. A multi-architecture image was rejected when the function was created.
- [Choosing an AWS container service](/architecture/choosing-a-service/) explains when Lambda fits and when it doesn't.

## Facts we've checked

From the AWS documentation, checked on 2026-11-20:

- A container image for Lambda can be at most **10 GB** uncompressed, including all layers ([Lambda quotas](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html)).
- A function can run for at most **30 minutes** per invocation ([Lambda quotas](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html)).
- The image must target **one** architecture. Lambda doesn't support multi-architecture images ([container images](https://docs.aws.amazon.com/lambda/latest/dg/images-create.html)). We reproduced this.

## Coming next

1. A lab: package and deploy a Lambda function as a container image, measure its cold start, and clean up.
2. An incident on initialisation failures beyond architecture mismatches.

Until then, the [Lambda best practices](https://docs.aws.amazon.com/lambda/latest/dg/best-practices.html) in the AWS documentation are the reference.
