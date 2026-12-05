---
title: Practice the AWS container service choices
description: Build evidence across Container Atlas's service paths with local exercises, existing AWS labs, and a service comparison.
sidebar:
  order: 20
  label: Service practice workbook
atlas:
  type: practice
  status: draft
  last_reviewed: 2026-12-05
  level: beginner
  environment: conceptual
  competencies:
    - architecture.choose-service
    - foundations.images.layers
  references:
    - title: Amazon ECS overview
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/Welcome.html
    - title: Amazon EKS overview
      url: https://docs.aws.amazon.com/eks/latest/userguide/what-is-eks.html
    - title: AWS Lambda container images
      url: https://docs.aws.amazon.com/lambda/latest/dg/images-create.html
    - title: What is AWS Batch?
      url: https://docs.aws.amazon.com/batch/latest/userguide/what-is-batch.html
    - title: AWS Elastic Beanstalk Docker platforms
      url: https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/create_deploy_docker.html
    - title: What is Red Hat OpenShift Service on AWS?
      url: https://docs.aws.amazon.com/rosa/latest/userguide/what-is-rosa.html
  known_limitations:
    - This workbook links to the labs and lessons present in the repository. Lab availability and verification status can change; check each lab page and the generated Labs list before starting.
    - Exercises do not replace the integrated project that should follow this practice. Several AWS services have no self-contained lab in the repository, and the ROSA lab requires an existing cluster.
---

This workbook helps you practise the **choices and operating differences** across AWS container services. It uses existing lessons and labs; it does not assume you have access to every service or ask you to create resources just to complete a comparison.

Keep a short evidence log as you go. For each exercise, write down what you did, what you observed, and what you would explain to a teammate. Reading a page is preparation; the evidence log is your demonstration.

## Before you start

- If containers are new to you, complete [What a container actually is](/foundations/what-is-a-container/) and [Images, layers and platforms](/foundations/images-layers-platforms/) locally first. These use a local container runtime and create no AWS resources.
- If AWS is new to you, read [Before your first AWS container lab](/foundations/first-aws-container-lab/) and the [lab safety standard](/about/lab-safety/).
- Check the live [Labs list](/labs/) for each lab's status, permissions, duration, cost and cleanup steps. Use one AWS lab at a time and verify cleanup before starting another.

## Exercise 1: make the same image usable in different places

**Runs locally; no AWS charges.**

1. Work through [Images, layers and platforms](/foundations/images-layers-platforms/). Build a small image with Docker or Podman and inspect its layers and platform.
2. Explain how the image is different from a running container, and why a tag and an image digest answer different questions.
3. Find an image pull or architecture failure in the [Incident Library](/incidents/). Before opening the explanation, write down the evidence that would distinguish a missing image from a platform mismatch.

**Checkpoint:** you can name the image reference you built, identify its platform, and explain what evidence you would collect before changing AWS permissions.

## Exercise 2: compare what each service is for

**Runs from the service chooser and lessons; no AWS resources needed.**

Use the [service chooser](/architecture/choosing-a-service/) for these three workloads. Record the service it recommends, the rule that most influenced the result, and one fact that could change your choice.

| Workload | Question to answer |
|---|---|
| A small HTTP API that should stay available and scale with requests | Which service owns the long-running service lifecycle? What does the team still configure? |
| A file conversion that runs when a file arrives and then exits | Would a function or a queued job fit better? What runtime limit or retry behavior matters? |
| A web application whose team already operates Kubernetes and uses Kubernetes APIs | What does EKS or ROSA add, and what does the team still operate? |

Remember that **ECR stores images**, while ECS, EKS, Lambda, Batch and Elastic Beanstalk run workloads. **Fargate is a compute option used by services such as ECS and Batch**, not a separate orchestrator. The [chooser's rules and limitations](/architecture/choosing-a-service/) are part of the exercise: challenge a result when the workload assumptions do not fit.

**Checkpoint:** your comparison names the workload shape, the deployment unit (service, function or job), who manages the runtime, and a cost or constraint that could change the decision.

## Exercise 3: deploy, observe and clean up using existing labs

**These activities create AWS resources or use a hosted sandbox. Costs and prerequisites vary.** Do only the paths relevant to your work. Check each page before starting; some pages are drafts and must not be treated as verified instructions.

| What to practise | Atlas material | Record this evidence |
|---|---|---|
| Publish an image to a registry | [Push an immutable image to ECR](/ecr/immutable-image-lab/) — draft lab | Repository URI, tag immutability behavior, and the digest of each image. |
| Run and size a task | [Run and size Fargate tasks](/fargate/task-sizing-lab/) — AWS-verified lab | Task definition CPU and memory, task IP/network mode, and what happened after cleanup. |
| Run an HTTP service | [First ECS Express Mode deployment](/ecs/express-first-deployment/) — AWS-verified lab | Service endpoint, deployment result, and the AWS resources Express Mode created. |
| Configure an ordinary ECS service yourself | [Standard ECS Fargate service](/ecs/standard-fargate-service/) — draft lab | Task definition, service deployment, ALB target health, task ENI security group, and cleanup verification. |
| Roll out a private image | [ECR-to-ECS release practice](/ecs/ecr-to-express-release/) — draft practice | Deployed image digest, response before and after release, rollback result, and cleanup verification. |
| Run a Kubernetes workload | [First deployment on EKS Auto Mode](/eks/auto-mode-first-deployment/) — AWS-verified lab | Manifest applied, endpoint verified, rollout behavior, and cluster cleanup. |
| Run a container as a function | [First Lambda function from a container image](/lambda/container-first-function/) — AWS-verified lab | Image digest, invocation result, and cold versus warm measurement. |
| Run work that starts and finishes | [First AWS Batch jobs on Fargate](/batch/first-job/) — AWS-verified lab | Job state sequence, retry or array-job result, and cleanup check. |
| Compare managed application platforms | [Beanstalk Standard](/elastic-beanstalk/standard-first-environment/) and [Beanstalk Cluster](/elastic-beanstalk/cluster-first-environment/) labs — AWS-verified | What each environment created, what it hides, release behavior, and what continues to cost while resources remain. |
| Try OpenShift on AWS | [First ROSA application](/rosa/first-application-lab/) — draft lab; requires an existing ROSA cluster | Project/namespace, route, application response, and cleanup result. |
| Try an ordinary private ECS service or Lambda container in a managed sandbox | [Private ECS service](/sandbox/ecs-private-service/) and [Lambda container](/sandbox/lambda-container/) — hosted sandbox, draft | How you reached the workload and which access boundary controlled it. |

For each AWS activity, use a sandbox account, follow the lab's listed permissions and cost estimate, and run its cleanup verification. Do not copy an `aws-verified` label from this table as a substitute for checking the page's current status and review date.

### Where guided AWS practice is still limited

The repository does **not** provide the same guided AWS practice for every service:

- [Build a standard ECS Fargate service](/ecs/standard-fargate-service/) walks through a task definition, service, VPC networking, ALB target health and cleanup. It is a draft and has not been run in AWS; the standalone Fargate task and ECS Express Mode labs are independently verified and cover different deployment models.
- The ROSA lab deploys into an existing cluster; it does not teach cluster creation or its full cost and access setup.
- The ECR-to-ECS release workflow is a draft practice, and the ECR and ROSA lab pages are also marked draft. Treat them as material for review, not verified lab runs.

These are real limits of the current practice set. If a step is missing, record it as a gap in your evidence log rather than guessing at an AWS command or assuming that one service's workflow transfers unchanged to another.

## Exercise 4: diagnose across service boundaries

**Read-only; no AWS resources needed.**

Choose one incident from each group below. For each, list the first three observations you would gather and the service boundary where you think the failure occurs: image/registry, application process, compute or orchestration, networking, or health/routing.

- Image or process: [image pull failures](/incidents/image-pull-failures/), [container exits immediately](/incidents/container-exits-immediately/), or [exec format error](/incidents/exec-format-error/).
- Service or scheduler: [ECS service never stabilizes](/incidents/service-never-stable/), [Batch job stuck RUNNABLE](/incidents/batch-stuck-runnable/), or [EKS Auto Mode has no nodes](/incidents/auto-mode-no-nodes/).
- Platform-specific: [Lambda read-only filesystem](/incidents/lambda-readonly-filesystem/), [Beanstalk release never goes live](/incidents/beanstalk-release-never-live/), or [ROSA UID rejected by SCC](/incidents/rosa-scc-uid-rejection/).

**Checkpoint:** you can say which evidence would confirm or rule out your first hypothesis, and which AWS service owns the next diagnostic step.

## Finish with a service comparison record

For each service you practised, save one row in your evidence log:

| Service or layer | What you deployed | Who manages the runtime | One failure you can diagnose | Cost/cleanup evidence |
|---|---|---|---|---|
| Example: ECS with Fargate | Long-running web service | ECS schedules tasks; Fargate supplies task compute | Service events plus task stop reason and logs | Lab's cost card and cleanup verification |

This record should make it clear which parts you can demonstrate and which still need a lab or more practice. It is a preparation exercise, not a substitute for the integrated capstone project.
