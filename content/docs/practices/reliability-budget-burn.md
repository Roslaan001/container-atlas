---
title: Measure release impact against an SLO
description: Run a real ECS Fargate release exercise in AWS, measure customer-facing results, correlate service and load-balancer evidence, and verify recovery.
sidebar:
  order: 23
atlas:
  type: practice
  services: [Amazon ECS, AWS Fargate, Amazon CloudWatch, Application Load Balancer]
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-27
  level: intermediate
  environment: aws
  competencies:
    - observability.slo.error-budgets
    - observability.alarms.user-impact
    - observability.events.correlate
    - foundations.health.checks
    - foundations.distributed.resilience
  references:
    - title: Google SRE Workbook, Service Level Objectives
      url: https://sre.google/workbook/implementing-slos/
    - title: Google SRE Workbook, Error Budget Policy
      url: https://sre.google/workbook/error-budget-policy/
    - title: Google SRE Workbook, Alerting on SLOs
      url: https://sre.google/workbook/alerting-on-slos/
    - title: Amazon ECS deployment circuit breaker
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/deployment-circuit-breaker.html
    - title: Amazon ECS service metrics
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/available-metrics.html
  known_limitations:
    - The probe sends generated requests to a real temporary AWS service. It is hands-on test traffic, not customer traffic.
    - This short run cannot establish a production rolling 30-day SLI or production capacity. Report only measured request counts, the run window, and resource states.
    - The bad release intentionally listens on the wrong container port in an isolated stack. It tests ECS deployment protection and recovery; it does not test a production incident, a dependency retry policy, or idempotency.
  assessment:
    mode: practical
    objective: Measure real user-facing responses during protected and unprotected ECS releases, calculate the observed request-based SLI and error-budget impact, correlate that result with AWS service evidence, and verify recovery.
    task: |
      Run the isolated ECS Fargate exercise in AWS. Record the baseline, the release protected by the deployment circuit breaker, the release without that protection, and the healthy rollback. Use the actual probe output, ECS events, target health and CloudWatch alarms. Do not substitute example counts or label a short test as a 30-day production SLI.
    acceptance_criteria:
      - Record the actual eligible HTTP requests, successful responses, failed responses and timeouts for each probe window.
      - State the request-based SLI and target; calculate the allowed bad-request count for the measured test window and the budget consumed by observed bad requests.
      - Correlate the task-definition revision and deployment events with target health, probe response codes and CloudWatch alarm state.
      - Explain why a running or healthy ECS task does not prove that the load balancer is successfully serving requests.
      - Compare the circuit-breaker-protected rollout with the rollout that has protection disabled, using only observed results.
      - Verify recovery by probing the restored known-good revision and confirming the ECS service and target group are healthy.
      - Record cleanup verification and keep the test result separate from any production SLI claim.
      - Keep the response self-assessed; do not claim independent competency verification.
    evidence: command-output
    evaluation: self-assessed
---

## Run the AWS exercise

This practice creates a temporary VPC, Application Load Balancer, ECS cluster, Fargate service, CloudWatch alarms and an in-VPC probe task. It sends real HTTP requests to those AWS resources, deploys a task definition that listens on the wrong port, compares protected and unprotected rollouts, restores the good revision and removes the stack.

The exercise requires AWS CLI v2, Python 3, `curl`, credentials with the permissions described by the script, and an AWS region with two available Availability Zones. It defaults to `eu-west-2`. Read the [`reproduce-ecs.sh` script](https://github.com/Roslaan001/container-atlas/blob/main/evidence/ecs-alarms/reproduce-ecs.sh) and its [`stack.yaml` template](https://github.com/Roslaan001/container-atlas/blob/main/evidence/ecs-alarms/stack.yaml) before running. The script’s documented estimate is about US$0.10 per run; it removes the temporary stack on exit.

From the repository root, choose a private output directory and run:

```sh
AWS_REGION=eu-west-2 \
OUT=/tmp/atlas-reliability-run \
evidence/ecs-alarms/reproduce-ecs.sh
```

Do not run another copy at the same time: the lab uses fixed stack, cluster, service and alarm names. The output directory contains the probes and release observations. Keep credentials and the temporary ALB address out of a public evidence record.

## Analyze the measured run

Use the request counts from each probe window. For a window with `n` eligible requests, `g` successful responses and `b` bad responses:

```text
SLI = g / n
allowed bad requests in this test window = n × (1 − SLO target)
budget consumed in this test window = b / allowed bad requests
```

For a 99.9% target, use 0.001 as the bad-request fraction. If the allowed count is fractional, state the expected count and explain that one integer bad request can exceed the small test window’s budget. Do not turn this short probe into a 30-day production measurement. A production SLO requires the production eligible-request count and bad-request count from its full rolling window.

Compare the initial healthy revision with the two real release attempts:

1. With the deployment circuit breaker enabled, ECS should reject the unhealthy revision and return to the known-good task definition. Check the actual deployment events and probe output.
2. With the circuit breaker disabled and the old tasks stopped before replacement, observe what the probe and ALB target health report while the bad revision is active.
3. Restore the known-good revision. Confirm the service becomes stable, the target is healthy and the probe returns HTTP 200 again.

Use CloudWatch alarm history for `HTTPCode_ELB_5XX_Count`, `UnHealthyHostCount` and `HealthyHostCount`. Compare the alarm timestamps with ECS deployment events and the probe’s response changes. The bad revision listens on port 5000 while its task and target group expect port 8080. Confirm that diagnosis from the service events, task logs and target-health reason before describing it as the cause.

## Recovery and evidence

The recovery is a rollback to the known-good task definition. Verify it with the same request probe and service/target health signals used during the failure. In a real incident review, include the measured impact, the exact observation window, deployment and alarm timestamps, the recovery decision and follow-up owners. Keep the review blameless.

Submit a short record containing:

- the run date, AWS region, probe window and actual counts;
- the SLI and test-window budget calculation;
- the task-definition revisions, ECS deployment events, target-health reason and alarm transitions;
- the rollback and recovery evidence; and
- stack cleanup verification and remaining limits.

Do not include the account ID, credentials, or a public endpoint that is still active.
