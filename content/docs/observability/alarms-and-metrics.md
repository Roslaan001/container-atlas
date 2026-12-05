---
title: Alarms that match what users feel
description: Three common load balancer alarms on an ECS service, measured against what users actually got during a safe failed release and a real outage, plus what Container Insights adds.
sidebar:
  order: 1
  label: Alarms and metrics
atlas:
  type: lesson
  status: aws-verified
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-20
  level: intermediate
  environment: aws
  aws_region: eu-west-2
  tested_with:
    - Amazon ECS on AWS Fargate, a service of two 0.25 vCPU / 512 MiB tasks behind an Application Load Balancer
    - CloudWatch alarms with a 60-second period and one evaluation period
    - CloudWatch Container Insights with enhanced observability on the ECS cluster
    - AWS CLI 2.41.2
  competencies:
    - observability.alarms.user-impact
    - observability.metrics.container
    - observability.events.correlate
  references:
    - title: CloudWatch metrics for your Application Load Balancer
      url: https://docs.aws.amazon.com/elasticloadbalancing/latest/application/load-balancer-cloudwatch-metrics.html
    - title: Configuring how CloudWatch alarms treat missing data
      url: https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/AlarmThatSendsEmail.html
    - title: How the Amazon ECS deployment circuit breaker detects failures
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/deployment-circuit-breaker.html
    - title: Container Insights
      url: https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/ContainerInsights.html
    - title: Amazon CloudWatch pricing
      url: https://aws.amazon.com/cloudwatch/pricing/
  known_limitations:
    - Measured in three runs in eu-west-2, two on 2026-11-20 and one on 2026-11-21 (evidence/ecs-alarms in the repository). The alarm timeline comes from the second run; the first stopped before the outage because of a setting ECS rejected (see "A setting ECS refused"). The third run gave the same pattern.
    - 'In the first run, the safe failed release had 3 timeouts out of 147 requests. They didn''t happen again: none out of 150 in the second run, and in the third none out of 158 from this machine and none out of 167 from a second probe running inside the same VPC.'
    - 'Container Insights cost nothing in our account this month: its metrics are billed as CloudWatch custom metrics, and our use stayed inside the free tier. To see yours, open Cost Explorer, filter Service to CloudWatch and group by Usage type (`CW:MetricMonitorUsage` for metrics); figures appear about a day later.'
---

A service has many signals: target health, task counts, CPU, memory, error rates. When something goes wrong, most of them move. The question for an alarm is simple: **does it fire when users are affected, and stay quiet when they aren't?** We measured three common ones.

## The setup

An ECS service of two Fargate tasks behind an Application Load Balancer, with a synthetic check requesting the site every 2 seconds, and three alarms on the load balancer's metrics, each evaluated every minute:

| Alarm | Metric | Fires when |
|---|---|---|
| **5xx errors** | `HTTPCode_ELB_5XX_Count`, sum | more than 5 in a minute |
| **Unhealthy targets** | `UnHealthyHostCount`, maximum | any target is unhealthy |
| **No healthy targets** | `HealthyHostCount`, minimum | fewer than 1, with missing data treated as breaching |

Then we deployed a broken release twice: once with ECS's **deployment circuit breaker** on, and once with nothing protecting users.

## What happened

| | What users got | 5xx | Unhealthy targets | No healthy targets |
|---|---|---|---|---|
| Healthy service, just started | 47 of 47 OK | quiet | quiet | **fired** |
| Broken release, circuit breaker on | 150 of 150 OK | quiet | **fired** (and flapped) | quiet |
| Broken release, no protection | **148 of 164 failed** (503, then 502) | **fired** | fired | fired |

Only the **5xx alarm** matched what users got in all three cases.

- **The no-healthy-targets alarm fired on a healthy service.** For the first few minutes after the service started, `HealthyHostCount` had no data, and the alarm treated missing data as breaching. It went to ALARM at 15:37:54 UTC and back to OK at 15:40:54.
- **The unhealthy-targets alarm fired for a release users never noticed.** With the circuit breaker on, ECS started a new task, the load balancer found it unhealthy, ECS rolled back ("deployment failed: tasks failed to start", "rolling back to deployment …"), and users kept getting the old version the whole time. The alarm still went off, back on, and off again within four minutes.

### How long the real outage took to alarm

| UTC | Event |
|---|---|
| 15:47:16 | Broken release deployed with `minimumHealthyPercent` 0 |
| 15:47:58 | First user request fails (`503`) |
| 15:51:33 | **5xx alarm fires**, 3 min 35 s after users were affected |
| 15:52:54 | No-healthy-targets alarm fires |
| 15:52:59 | Unhealthy-targets alarm fires |

Even a one-minute alarm on the right metric took **three and a half minutes** to fire. In a third run on 2026-11-21 it took 3 minutes 17 seconds. Metrics arrive in CloudWatch after the minute they describe, and the alarm then evaluates them. Plan your alerting around that delay, not around the period.

## What the circuit breaker did

With `deploymentCircuitBreaker={enable=true,rollback=true}` and `minimumHealthyPercent=100`, ECS kept the old tasks running while the new one failed, then rolled back by itself:

```text title="ECS service events (trimmed)"
16:44:42  (deployment …) deployment failed: tasks failed to start.
16:44:42  rolling back to deployment …
16:44:52  (task …) (port 8080) is unhealthy in (target-group …)
16:46:02  (service web) has reached a steady state.
```

The CLI printed these times in UTC+1. The rollback came about four minutes after the deploy started.

## A setting ECS refused

To cause the outage, we first tried `minimumHealthyPercent=0` with `maximumPercent=100`, which stops the old tasks before starting new ones. ECS refused:

```text
InvalidParameterException: The service couldn't be updated because Availability Zone Rebalancing does not support
maximumPercent <= 100 % as deployment configuration…
```

Newer ECS services have **Availability Zone rebalancing** turned on, and it needs room to start tasks before stopping others. We had to add `--availability-zone-rebalancing DISABLED` to make this unsafe deployment possible. That's a useful default.

## What Container Insights adds

The load balancer tells you what users get. **Container Insights** tells you what the tasks are doing. With enhanced observability turned on for the cluster, CloudWatch published **28 metrics for the service** (CPU, memory, network and storage per service, task and container, plus task and deployment counts) and **859 metrics for the cluster** across the two runs.

```text title="The service, maximum per 5 minutes"
MemoryUtilized     11 MiB in every interval, of 512 MiB reserved per task
CpuUtilized        7–14 CPU units, of 256 reserved per task
RunningTaskCount   2, 3 during the safe rollout, 1 during the outage
```

Two things only these metrics showed:

- **The task had more than 40 times the memory it used.** That's the kind of default the [cost track](/cost/) asks you to look for, and see [task memory](/ecs/task-memory/) before resizing.
- **The task count dropped during the outage**, a clear signal that something stopped tasks, which the 5xx count alone doesn't explain.

Container Insights is charged separately; check [CloudWatch pricing](https://aws.amazon.com/cloudwatch/pricing/) before turning it on everywhere.

## Checklist

- Alarm on **user-facing** signals first: load balancer 5xx (and latency), compared with a threshold that matters to you.
- Use target health and task counts for **diagnosis and dashboards**, not for paging, unless you accept the noise.
- Decide how each alarm **treats missing data**. `breaching` pages you for a service that's just starting.
- Expect a few minutes between users being affected and the alarm firing.
- Keep the **deployment circuit breaker** on, and never deploy with `minimumHealthyPercent` 0 to a service users depend on.
