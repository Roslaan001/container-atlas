---
title: How best practices work here
description: Every Container Atlas best practice links to its AWS source and adds measured evidence, trade-offs, and a way to check your environment.
sidebar:
  order: 0
atlas:
  type: meta
  status: draft
  last_reviewed: 2026-11-20
  references:
    - title: Amazon EKS Best Practices Guide
      url: https://docs.aws.amazon.com/eks/latest/best-practices/introduction.html
    - title: Amazon ECS best practices
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/ecs-best-practices.html
    - title: Optimizing performance for Amazon ECR
      url: https://docs.aws.amazon.com/AmazonECR/latest/userguide/performance.html
---

**AWS practices are based on official AWS documentation and link to the relevant section. Local practices use the applicable project or tool documentation. Container Atlas adds measured evidence, trade-offs, and checks.**

AWS maintains the guidance and updates it when the services change. Container Atlas adds what a guidance page usually can't:

| Section | What it contains | Source |
|---|---|---|
| **AWS guidance** | What the AWS page recommends, summarised and linked to the section | AWS |
| **Evidence** | What happens when you don't follow it, reproduced in AWS or locally, usually from an incident in the [Incident Library](/incidents/exit-code-137/) | Container Atlas, labelled as measured |
| **Trade-offs** | When following it costs something | Container Atlas |
| **How to check** | A command or tool that tells you whether you comply | Container Atlas, tested |

When evidence on a practice page differs from AWS documentation, the page says so explicitly and includes the evidence.

## The practices

| Practice | Applies to |
|---|---|
| [Handle SIGTERM in every container](/practices/handle-sigterm/) | Every service |
| [Make image tags immutable, and deploy by digest](/practices/ecr-immutable-tags/) | Amazon ECR |
| [Scan language packages, not just the OS](/practices/ecr-scan-language-packages/) | Amazon ECR |
| [Tune load balancer health checks and draining for ECS](/practices/ecs-load-balancer-tuning/) | Amazon ECS |
| [Design an ECS task definition and separate its IAM roles](/practices/ecs-task-definition-design/) | Amazon ECS, Fargate, Amazon ECR |
| [Configure EKS probes for how your application behaves](/practices/eks-probes/) | Amazon EKS |
| [Set CPU requests and limits deliberately on EKS](/practices/eks-requests-limits/) | Amazon EKS |
| [Right-size container resources from workload evidence](/practices/container-rightsizing/) | Local, offline resource-sizing scenario |
| [Observe EKS pod autoscaling under bounded load](/practices/eks-hpa-autoscaling/) | Amazon EKS |
| [Verify ECS service target tracking with bounded load](/practices/ecs-service-autoscaling/) | Amazon ECS, Fargate |
| [Keep Lambda initialisation lean](/practices/lambda-lean-init/) | AWS Lambda |
| [Practice the AWS container service choices](/practices/service-practice-workbook/) | Cross-service |
| [Capstone: plan, release and operate a container workload on AWS](/practices/container-atlas-capstone/) | Cross-service |
| [Capstone: build and operate a local container](/practices/local-container-foundations-capstone/) | Local container foundations |
| [Capstone: investigate and recover from a container incident](/practices/container-incident-operations-capstone/) | Local incident response and reliability |
| [Compare and harden local container security controls](/practices/container-isolation-controls/) | Local container security |
| [Trace a local container network path](/practices/local-container-network-path/) | Local container networking |
| [Diagnose local DNS, HTTP and TLS failures](/practices/dns-http-tls-diagnostics/) | Local networking fundamentals |
| [Investigate a reliability budget burn](/practices/reliability-budget-burn/) | Cross-service reliability and observability |
| [Trace a request across local containers](/practices/trace-propagation/) | Local OpenTelemetry tracing |
| [Build container images for ROSA restricted-v2 SCC](/practices/rosa-scc-compatible-images/) | ROSA |
| [Verify an image inventory and release signature locally](/practices/supply-chain-verification/) | Local software supply-chain security |
| [Sign and verify an ECR image with AWS Signer](/practices/aws-ecr-managed-signing/) | Amazon ECR and AWS Signer |
| [Enforce signed-image policy at Kubernetes admission](/practices/container-image-admission/) | Local Kubernetes policy enforcement |
| [Measure container performance under bounded load](/practices/container-performance-load-test/) | Local performance engineering |
| [Profile and compare container performance](/practices/container-performance-investigation/) | Local profiling and release-regression investigation |

## Where the guidance comes from

| Service | AWS source | Notes |
|---|---|---|
| **Amazon ECS** | [Amazon ECS best practices](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/ecs-best-practices.html), part of the ECS Developer Guide | Covers networking, security, task sizing, capacity, load balancer health checks and connection draining, among others. |
| **Amazon EKS** | [Amazon EKS Best Practices Guide](https://docs.aws.amazon.com/eks/latest/best-practices/introduction.html) | Separate guide with chapters on security, reliability, networking, scalability, cluster upgrades, cost optimisation, Karpenter and [EKS Auto Mode](https://docs.aws.amazon.com/eks/latest/best-practices/automode.html). |
| **Amazon ECR** | No single best-practices page. Guidance is spread across the ECR User Guide: [performance](https://docs.aws.amazon.com/AmazonECR/latest/userguide/performance.html), [tag immutability](https://docs.aws.amazon.com/AmazonECR/latest/userguide/image-tag-mutability.html), [lifecycle policies](https://docs.aws.amazon.com/AmazonECR/latest/userguide/LifecyclePolicies.html) and [image scanning](https://docs.aws.amazon.com/AmazonECR/latest/userguide/image-scanning.html) | Each ECR practice page cites the specific page it relies on. |

AWS documentation URLs return a normal page even when a page doesn't exist, so ordinary link checkers can't catch a broken AWS link. A weekly job (`scripts/check-aws-doc-links.mjs`) checks every AWS link on the site by its page title.

## Checking a real account

Container Atlas never connects to your AWS account. To check an existing environment, use the tools that run with your own credentials: AWS Security Hub (with its ECS, EKS and ECR controls), EKS cluster insights, AWS Trusted Advisor, and open-source tools such as Prowler, kube-bench and Kubescape. Each practice page lists the relevant check. The reasoning is recorded in `docs/adr/0002-no-hosted-account-connection.md` in the repository.
