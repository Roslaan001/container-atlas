---
title: Keep Lambda initialisation lean
description: What runs outside your handler runs on every cold start. AWS's guidance on using the execution environment well, and what one heavy import cost us.
atlas:
  type: practice
  services: [Lambda]
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: intermediate
  environment: aws
  aws_region: eu-west-2
  tested_with:
    - AWS Lambda, x86_64, 512 MB, image from public.ecr.aws/lambda/python:3.13
  competencies:
    - lambda.performance.cold-starts
  references:
    - title: Best practices for working with AWS Lambda functions (AWS documentation)
      url: https://docs.aws.amazon.com/lambda/latest/dg/best-practices.html
  known_limitations:
    - Cold-start measurements come from two runs of the AWS-verified Lambda lab on 2026-11-22 (six cold starts per version, eu-west-2). AWS execution-environment reuse guidance and the CloudWatch Logs check command on this page were rechecked against documentation on 2026-12-26 and not separately re-run in AWS.
---

## AWS guidance

From [Best practices for working with AWS Lambda functions](https://docs.aws.amazon.com/lambda/latest/dg/best-practices.html):

> Take advantage of execution environment reuse to improve the performance of your function. Initialize SDK clients and database connections outside of the function handler, and cache static assets locally in the `/tmp` directory. Subsequent invocations processed by the same instance of your function can reuse these resources.

Code outside the handler runs **once per execution environment**, during the cold start. That's the right place for work that every invocation reuses, and the wrong place for anything that isn't needed.

## Evidence

From the [Lambda container image lab](/lambda/container-first-function/), the same function with and without `import pandas` at module level:

| | Without pandas | With pandas |
|---|---|---|
| Cold start (Init Duration) | 100–301 ms | 550–894 ms, one outlier of 4,348 ms |
| Warm invocation | 1.4–1.6 ms | 2.2–2.4 ms |

One import added roughly half a second to **every** cold start. Once loaded, it cost almost nothing per invocation.

## How to apply

1. Create SDK clients, connections and configuration **outside** the handler, as AWS recommends, so warm invocations reuse them.
2. Import heavy libraries **only if most invocations need them**. If only one code path uses a library, import it inside that path, so the cost lands on the invocations that need it.
3. Remove unused imports and dependencies. Unused module-level imports execute during `Init Duration` even if your handler never calls them, and unused installed packages increase image size, maintenance overhead, and vulnerability surface.

## How to check

Every invocation's `REPORT` line in CloudWatch Logs includes `Init Duration` when it was a cold start:

```console
aws logs filter-log-events --log-group-name /aws/lambda/<function> \
  --filter-pattern '"Init Duration"' --query 'events[].message' --output text
```

Look at the spread, not one value: in our runs, cold starts for the same image varied by a factor of three, with one much larger outlier.

## Trade-offs

Lazy imports move the cost rather than remove it: the first invocation that takes the slow path pays it instead. That's usually better than every cold start paying it, but it makes that path's latency less predictable.
