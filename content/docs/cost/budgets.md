---
title: Get warned before the bill does
description: Set up AWS Budgets alerts on actual and forecasted spend for container workloads, and the cost allocation tag trap that makes a budget silently track nothing.
sidebar:
  order: 2
  label: Budget alerts
atlas:
  type: lesson
  status: aws-verified
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-20
  level: beginner
  environment: aws
  aws_region: us-east-1
  tested_with:
    - AWS Budgets API (us-east-1), cost budgets with ACTUAL and FORECASTED notifications to an Amazon SNS topic
    - AWS CLI 2.41.2
  competencies:
    - finops.budgets.alerts
  references:
    - title: Managing your costs with AWS Budgets
      url: https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-managing-costs.html
    - title: Creating a cost budget
      url: https://docs.aws.amazon.com/cost-management/latest/userguide/create-cost-budget.html
    - title: Setting budget filters
      url: https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-create-filters.html
    - title: Activating user-defined cost allocation tags
      url: https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/activating-tags.html
    - title: AWS Budgets pricing
      url: https://aws.amazon.com/aws-cost-management/aws-budgets/pricing/
  known_limitations:
    - Tested on 2026-11-20 by creating, reading and deleting temporary budgets (evidence/budgets in the repository). Spend amounts are replaced with <amount> so no real account spending is published.
    - We didn't wait for an alert to fire. AWS Budgets updates up to three times a day, so a test alert can take hours.
---

A budget alert doesn't stop anything. It tells you that something is still running, usually hours before you'd notice on your own. Every lab on this site recommends one in the [lab safety standard](/about/lab-safety/).

## What AWS Budgets does

- It compares your cost with a limit you set, per month (or other period), optionally **filtered** to a service, a Region, an account or a tag ([filters](https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-create-filters.html)).
- It can alert on **actual** spend ("after accruing") and on **forecasted** spend ("before accruing") ([managing costs](https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-managing-costs.html)).
- Its data "is updated up to three times a day", so an alert can come hours after the charge.
- Budgets with only notifications are free to monitor; budgets with **actions** are free for the first two and then cost US$0.10 a day each ([pricing](https://aws.amazon.com/aws-cost-management/aws-budgets/pricing/), 2026-11-20).

## A budget for your container spending

```bash
aws budgets create-budget --account-id 111122223333 \
  --budget '{"BudgetName":"ecs-monthly","BudgetType":"COST","TimeUnit":"MONTHLY",
             "BudgetLimit":{"Amount":"5","Unit":"USD"},
             "CostFilters":{"Service":["Amazon Elastic Container Service"]}}' \
  --notifications-with-subscribers '[
    {"Notification":{"NotificationType":"ACTUAL","ComparisonOperator":"GREATER_THAN","Threshold":80,"ThresholdType":"PERCENTAGE"},
     "Subscribers":[{"SubscriptionType":"EMAIL","Address":"you@example.com"}]},
    {"Notification":{"NotificationType":"FORECASTED","ComparisonOperator":"GREATER_THAN","Threshold":100,"ThresholdType":"PERCENTAGE"},
     "Subscribers":[{"SubscriptionType":"EMAIL","Address":"you@example.com"}]}]'
```

In our test the subscriber was an SNS topic instead of an email address, so nobody got mail. Reading it back:

```text title="describe-budget and describe-notifications-for-budget (amounts masked)"
Filters:  { "Service": ["Amazon Elastic Container Service"] }
Actual:   { "Amount": "<amount>", "Unit": "USD" }
Forecast: { "Amount": "<amount>", "Unit": "USD" }

ACTUAL      GREATER_THAN  80.0   NotificationState: OK
FORECASTED  GREATER_THAN  100.0  NotificationState: OK
```

**Alert on the forecast as well as the actual spend.** A forecast alert can warn you early in the month that you're heading over, while there's still time to delete something.

## The tag trap

Filtering by **service** catches everything ECS charges, but not the load balancers, NAT gateways and addresses around it (see [Costs that keep running](/cost/idle-costs/)). Filtering by a **tag** such as `project=container-atlas` catches all of it, if you tag everything. There's a catch.

User-defined tags have to be **activated** as cost allocation tags first: "For tags to appear on your billing reports, you must activate them" ([activating tags](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/activating-tags.html)). Our `project` tag wasn't. We created a tag budget anyway:

```text
tag status: Inactive
create-budget … "CostFilters":{"TagKeyValue":["user:project$container-atlas"]}   → accepted, no error
Forecast: null
tag-scoped budget actual spend is zero: True
```

The account had real costs on resources tagged `project=container-atlas` that month. **The budget was accepted without a warning, and tracked US$0.** It would never have alerted.

To fix it, activate the tag in **Billing and Cost Management → Cost allocation tags**, or with the `UpdateCostAllocationTagsStatus` API. AWS says it can take up to 24 hours for a new tag key to appear there and up to another 24 hours to activate. After that, a budget can use it (with the `user:` prefix, as above).

## Checklist

- One **account-wide** monthly budget with actual and forecast alerts, at a level that would surprise you.
- Optional narrower budgets per service or per tag.
- **Activate your cost allocation tags** before you rely on a tag budget, then check that it shows spend.
- Remember the delay: a budget alert is a safety net, not a real-time monitor. Cleanup checks like the labs' `verify-cleanup.sh` are the real-time part.
