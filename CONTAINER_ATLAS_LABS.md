# Container Atlas laboratory catalogue and requirements

## Existing engineering assets

The repository currently has 14 published lab pages under `content/docs/` and 12 project directories under `labs/`. Existing areas include ECR, ECS, EKS, Fargate, Lambda container images, Batch, Elastic Beanstalk and ROSA. Named directories include ECR immutable images, ECS Express, ECS Gateway, ECS EC2 capacity provider, EKS Auto Mode, EKS ECR release, Fargate sizing, Lambda container function, Batch, Beanstalk Standard/Cluster and ROSA application. The hosted sandbox is a separate optional service for selected content. Lab pages and folders should be inventoried from metadata before adding duplicates.

## Target lab sequence

| Level | Local-first laboratories | AWS laboratories after prerequisites |
|---|---|---|
| Beginner | Run and inspect a container; build Node/Python image; optimize layers; use Compose; diagnose ports, health, signals and resource limits. | Push image to ECR; deploy a basic ECS service with explicit cost and cleanup. |
| Intermediate | Kind/Minikube deployment, Services/Ingress, requests/limits, probes, Helm, Terraform plan, local image scanning. | Multi-container ECS; ECS pipeline; EKS app and ECR release; Kubernetes autoscaling; Argo CD/GitOps. |
| Advanced | Broken manifests/policies, local observability stack, supply-chain checks, workload/failure injection. | Production ECS/EKS, blue/green, multi-AZ, Prometheus/Grafana, secure pipeline, DR and cost optimization. |

## Required metadata and lab page structure

Every lab must declare title, difficulty, prerequisites, duration, services, tier, region where relevant, cost estimate and pricing date, ongoing hourly risk, cost drivers, resources, permissions, validation, cleanup command and cleanup verification. Add architecture diagram, commands/config, expected output, troubleshooting, local alternative and status/version context where applicable. Keep `environment`, `tested_with`, `verified_by`, `references` and limitations honest.

AWS labs must not run automatically from the website. They must disclose all billable resources, permission scope, cost assumptions and ongoing charges. Cleanup must be idempotent, failure-safe and verifiable. Sandbox use must follow ADR 0004; the site must never use a learner's AWS credentials.

## Acceptance checklist

1. Prerequisites are links to canonical knowledge pages.
2. Learner knows whether lab runs in browser, local environment, hosted sandbox or their own AWS account.
3. Local equivalent is offered when it teaches the same skill meaningfully.
4. Commands are copyable and shell assumptions are stated.
5. Validation is objective and shows expected behavior.
6. AWS-created resources and permissions are enumerated before the first create command.
7. Cost is an estimate with Region/date/price sources and is distinguished from actual charges.
8. Cleanup and read-only cleanup verification are supplied.
9. Content status matches tests actually executed.
10. Exercise maps to one or more competency outcomes and does not self-award demonstration without evidence.
