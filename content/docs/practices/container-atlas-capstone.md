---
title: "Capstone: plan, release and operate a container workload on AWS"
description: Choose a container service, justify its capacity and scaling boundaries, follow a release, investigate a failure, and present evidence of safe operation.
sidebar:
  order: 20
atlas:
  type: practice
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-27
  level: intermediate
  environment: aws
  services: [ECR, ECS, EKS, Lambda, AWS Batch, Elastic Beanstalk, ROSA]
  competencies:
    - architecture.choose-service
    - ecr.basics.push-pull
    - security.images.pin
    - security.iam.workload-roles
    - observability.logs.find
    - observability.metrics.container
    - finops.compare.cost-shape
    - finops.rightsizing.defaults
    - ecs.autoscaling.target-tracking
    - eks.autoscaling.pods
  references:
    - title: AWS Well-Architected Framework, Operational Excellence Pillar
      url: https://docs.aws.amazon.com/wellarchitected/latest/operational-excellence-pillar/welcome.html
    - title: AWS Well-Architected Framework, Security Pillar
      url: https://docs.aws.amazon.com/wellarchitected/latest/security-pillar/welcome.html
    - title: AWS Well-Architected Framework, Cost Optimization Pillar
      url: https://docs.aws.amazon.com/wellarchitected/latest/cost-optimization-pillar/welcome.html
  known_limitations:
    - This is an assessment brief, not a new lab. Deployment commands, permissions, cost estimates, cleanup and verification come from the selected existing lab. The ECS Fargate route has a live AWS project record; other service routes are not claimed as part of that run.
    - Some service choices have no dedicated end-to-end release lab in Container Atlas. The project asks learners to identify that boundary and use the linked lesson or an approved sandbox exercise; it does not imply equivalent lab coverage for every service.
---

This project brings Container Atlas skills together around one question: **can you choose an AWS container service for a workload, justify its capacity and scaling boundaries, release an image, operate it safely, and explain what you learned?** You will deploy one workload, not every service. The service decision and the evidence you collect matter more than the number of AWS resources you create.

The recorded hands-on route uses ECS on Fargate. Its release, health, IAM, cleanup and matching target-tracking evidence are in the [ECS Fargate project record](https://github.com/Roslaan001/container-atlas/blob/main/evidence/container-atlas-capstone/2026-12-26-project-record.md). The record distinguishes the selected service's deployment from the separate real ECS target-tracking run.

If you are new to containers, first complete the local [container foundations](/foundations/what-is-a-container/) and [image foundations](/foundations/images-layers-platforms/). Before using AWS, follow [the first-lab safety guide](/foundations/first-aws-container-lab/) and read the cost, permission, cleanup and verification sections of the lab you choose. You can complete the planning and local evidence portions without an AWS account.

## Scenario

A team needs to run a small workload on AWS. It has a container image, a limited budget, and an on-call engineer who must be able to tell whether a failed release is caused by the image, the AWS service, or the application. Your job is to recommend a runtime, deploy one version, release a change, and leave the environment clean.

Choose a workload shape that matches one of the available routes:

| Workload shape | A route with an Atlas lab | What the choice helps you learn |
|---|---|---|
| Long-running web service | [ECR to ECS Express release practice](/ecs/ecr-to-express-release/) or [ECS Express first deployment](/ecs/express-first-deployment/) | Image release, service health, rollout and rollback |
| Web application on Kubernetes | [EKS Auto Mode first deployment](/eks/auto-mode-first-deployment/) | Kubernetes workloads and service exposure on managed EKS |
| Function invoked by events or requests | [Lambda container first function](/lambda/container-first-function/) | Lambda's invocation model, image packaging and runtime limits |
| Work submitted as jobs | [AWS Batch first job](/batch/first-job/) | Queues, job definitions, execution and job logs |
| Application managed as a platform environment | [Elastic Beanstalk Standard first environment](/elastic-beanstalk/standard-first-environment/) or [Cluster first environment](/elastic-beanstalk/cluster-first-environment/) | Compare the platform abstraction and resources each option manages |
| OpenShift workload | [ROSA first application](/rosa/first-application-lab/) | OpenShift application deployment and its AWS-managed service boundary |

Atlas also has focused labs for [Fargate task sizing](/fargate/task-sizing-lab/) and [ECS shared ingress](/ecs/gateway-shared-ingress/). Those exercises can support your recommendation, but they do not replace a full release path. Use the [service chooser](/architecture/choosing-a-service/) and its visible rules to explain why your selected service fits. Include at least one alternative and the condition that would make you choose it instead.

## Project steps

### 1. Write down the workload and constraints

Describe the workload in plain language: how it starts, whether it serves requests or processes jobs, how long it runs, how quickly it must respond, what data it needs to keep, and what downtime it can tolerate. State the budget and who will operate it. Do not start with a service name.

Use the [service chooser](/architecture/choosing-a-service/) to compare at least three plausible options. Save the inputs and the rule-by-rule result, then write a short recommendation with one alternative. If a constraint is absent from the chooser, name it and decide how it affects your answer.

### 2. Prepare and release an image

Use the [immutable ECR image lab](/ecr/immutable-image-lab/) and, for a web service, the [ECR to ECS release practice](/ecs/ecr-to-express-release/). Record the image tag and digest, the identity that pushes it, and the identity the selected runtime uses to pull it. Explain why the deployment references the immutable artifact you tested.

For Lambda, Batch, Beanstalk, EKS or ROSA, follow the corresponding lab's own image steps and metadata. If that service's lab does not include the full ECR release workflow, mark the missing portion as an extension rather than assuming it is covered.

### 3. Deploy one route and define success

Complete the selected lab in a sandbox account, or use its documented local/conceptual material if you cannot create AWS resources. Before deployment, write down:

- the expected successful result (for example, a response, a function result, or a completed job);
- where logs and service health appear;
- the resources and permissions the lab will create or require;
- the estimated cost and the cleanup command plus its verification step.

Run only the one route you selected. Some labs create billable compute, load balancers or cluster control planes. Do not deploy several alternatives just to compare them; use the service chooser and the dated estimates in the labs for that comparison.

### 4. Make a capacity and scaling case

Use the [container rightsizing practice](/practices/container-rightsizing/) to
compare configured resources with workload evidence, explain headroom, and
identify the limits of the evidence. State the source and time window for every
measurement. The rightsizing practice's seven-day packet is fictional scenario
data; label it as simulated if you use it. Do not present its capacity index as
an AWS price, node count, or measured result for your selected workload.

Choose the scaling control that fits the route you deployed. For a long-running
ECS service, use the [ECS target-tracking practice](/practices/ecs-service-autoscaling/).
For an EKS web workload, use the [EKS HPA practice](/practices/eks-hpa-autoscaling/).
Complete only the route that matches your service; do not deploy both ECS and
EKS just to compare them. If your selected route is Lambda, Batch, Beanstalk, or
ROSA, describe its applicable scaling control from the linked service material
and say which practice evidence is unavailable for that route.

Before applying or evaluating a scaling change, record:

- the workload evidence source and observation window, including whether it is
  simulated, locally generated, or observed in AWS;
- current per-task or per-Pod requests/reservations and limits, replica/task
  count, and the headroom in your proposed setting;
- the scaling metric and target, minimum and maximum tasks or replicas (or the
  selected service's equivalent bound), and the cost ceiling for the exercise;
- the user-facing success signals and the stop and rollback conditions; and
- the scaling outcome: metric, desired and ready/running count, pending
  placement, and node or capacity-provider state where the selected service
  exposes them.

For an AWS run, use a dedicated non-production environment and the guardrails
and cleanup from the linked practice. Do not create billable infrastructure
outside that practice or change scaling settings on a shared or production
service. Any test that can increase capacity must have an explicit cost ceiling,
bounded scaling limits, and a cleanup path. If those safeguards are unavailable,
use the practice documentation to write the expected evidence plan and label
the result **not run**; reading it is not evidence of a successful scaling
decision. Keep Fargate task scaling, ECS EC2 capacity-provider scaling, EKS Pod
scaling, and EKS node scaling as separate claims.

### 5. Investigate one failure

Choose a failure that matches your workload and study its evidence before reading the resolution. For example, use [image pull failures](/incidents/image-pull-failures/) for ECR identity or networking, [a service that never becomes stable](/incidents/service-never-stable/) for health-check behavior, [exit code 137](/incidents/exit-code-137/) for memory or shutdown clues, or the [incident library](/incidents/) to find a service-specific case.

Write a short diagnosis with the observed evidence, the likely failing layer (image, identity, network, runtime or application), the check that distinguishes it from another plausible cause, and the recovery. If you cannot safely inject the failure in your lab, investigate the incident's supplied evidence instead; do not intentionally break a shared or production environment.

### 6. Review operations, security and cost

Use the selected service's production-readiness material and the shared [security](/security/), [observability](/observability/) and [cost](/cost/) guides. Your review should answer:

- Can the application identity access only what it needs, and is that identity distinct from the platform identity that starts the workload?
- Can an operator find the logs and a useful health or resource signal?
- Is the image pinned to a known release, and can you explain the image scanning and secret-handling limits of this exercise?
- Which resources keep charging while idle, and what hourly cost or cleanup delay should the operator expect?
- What check would you add before allowing the next release?

Separate what you observed in the lab from what you learned from documentation. A checklist item is not evidence that a control was enabled.

### 7. Clean up and prove it

Run the lab's cleanup command and its verification command. Record the verification result and the lab's remaining-cost guidance. If cleanup fails, follow that lab's recovery steps and confirm the named resources are gone before considering the project finished.

## What to submit

Keep a short project record that another engineer could review:

1. Workload description, constraints, chooser inputs and service recommendation.
2. Release evidence: image tag and digest, deployment result, and the safe rollback or retry path.
3. One failure diagnosis grounded in logs, events or the incident page.
4. Security, observability and cost review, with observed facts separated from assumptions.
5. A capacity and scaling record with its evidence source, observation window,
   resource headroom, scaling bounds, cost ceiling, outcome and rollback plan.
6. Cleanup verification and a note of any remaining uncertainty or uncovered lab step.

Do not include credentials, account identifiers, public endpoints that are still active, or unredacted screenshots in a public portfolio.

## Completion rubric

| Area | Complete when you can… |
|---|---|
| Service choice | Explain why the selected service fits the workload and what would change the choice. |
| Release | Identify the image digest and the distinct push, pull and application identities where applicable. |
| Capacity and scaling | Explain the evidence source and headroom, state bounded scaling controls and cost limits, and distinguish task/Pod scaling from node or capacity-provider changes. |
| Operations | Find the service's health state and logs, and use evidence to distinguish an application failure from an image, permission or network failure. |
| Safety | State the cost drivers, follow the lab's cleanup path, and show its verification result. |
| Communication | Hand another engineer a concise recommendation, failure diagnosis and list of known limits. |

Treat the capstone as demonstrated only when you can reproduce the reasoning and explain your evidence without following the page line by line. Mark any step you completed only by reading as **understood**, not as hands-on experience.
