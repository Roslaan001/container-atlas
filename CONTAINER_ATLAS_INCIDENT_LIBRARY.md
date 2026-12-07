# Container Atlas incident library plan

## Existing foundation

The repository has 17 incident pages and a generated index. `IncidentInvestigation` reveals evidence progressively, gathers an investigation decision and exposes hints in sequence. The content standard asks for scenario, impact, evidence, hypotheses, investigation, root cause, tested resolution, prevention, lessons and a senior challenge. Metadata includes service, symptoms, status, evidence source, tested environment and limitations.

Existing cases include generic container exits/image pulls/exec format, ECS stability and circuit breaker behavior, ECR/KMS denial, Fargate Spot drain, EKS Auto Mode node/consolidation cases, Batch failures, Elastic Beanstalk rollout behavior, Lambda read-only filesystem and ROSA security-context rejection.

## Priority scenarios to add or complete

| Service | Scenario families |
|---|---|
| ECS | Repeated task stops; service does not stabilize; deployment rollback; ECR pull; execution/task role confusion; ALB target health; Fargate subnet/ENI/networking; secrets injection; logging/FireLens; capacity-provider scaling. |
| EKS | Node join; Pending; CrashLoopBackOff; ImagePullBackOff; DNS/CoreDNS; VPC CNI/IP exhaustion; NetworkPolicy; EBS/EFS mount; HPA/Cluster Autoscaler/Karpenter; API access; certificate/upgrade; quota/resource exhaustion; Pod Identity/IRSA. |
| Cross-cutting | TLS/HTTP failures; DNS versus route versus security-group distinction; bad health check; bad image architecture; missing secret; CPU/memory pressure; cost anomaly and idle resource. |

## Scenario authoring model

Each incident should provide:

1. Searchable title, symptoms and difficulty.
2. Scenario constraints and architecture.
3. User-visible impact and environment/version.
4. Realistic sanitized logs, events, CLI/API output and configuration, with provenance.
5. Initial hypotheses, including one plausible but incorrect explanation.
6. Progressive evidence and hints; diagnosis remains hidden until the learner investigates.
7. Root cause, proof and a tested/documented resolution.
8. Prevention, monitoring and remediation links.
9. Reproduction instructions where safe and feasible.
10. References, review status/date, tested versions and known limitations.

Evidence must be either reproduced locally, reproduced in AWS, or explicitly identified as documentation-derived. Never fabricate logs, error strings or AWS command results. Redact account IDs, ARNs, IPs, hostnames and secrets. Local scenarios should precede cloud failure simulation whenever they can teach the same diagnostic skill.
