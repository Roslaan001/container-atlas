# Container Atlas implementation roadmap

This is a product roadmap, not a promise that a learner gains competency by reading pages. Priorities account for current repository coverage and the static-first architecture.

## Current status

Phase 0 is complete: the full repository check passes, draft lab pages and archives stay out of production, and the three high-severity npm advisories in the Wrangler toolchain were fixed within the declared version range. Milestone 1 documented the architecture and added the first Draft Linux slice. Milestone 2 now adds a sequenced Foundations, Docker and independent Kubernetes knowledge curriculum, new prerequisite competencies and on-page competency guidance. Content is still Draft pending independent review and execution evidence; the route and curriculum are authored, not a claim of professional mastery.

| Phase | Priority | Deliverable | Completion evidence |
|---|---:|---|---|
| 0. Stabilize current work | P0 | Reconcile chooser tests with the current ECS/EKS lab catalog; run content, unit, build, internal-link and built-site checks; inspect dependency advisories before proposing upgrades. | CI suite passes; dependency findings documented by package path; user working-tree changes preserved. |
| 1. Beginner foundations | P0 | **Authored in Milestone 2, Draft.** Linux/shell, cloud/AWS, networking, Git/YAML and application basics now have a connected starting route. | Independent review; local validation for commands; close remaining topic depth called out in the content matrix. |
| 2. Docker and container fundamentals | P0 | **Authored in Milestone 2, Draft.** CLI, Dockerfiles/cache, run/debug, networking, storage/Compose, security/optimization and OCI runtimes. | Add reproducible local labs and validate examples across supported Docker Engine/Desktop versions. |
| 3. AWS fundamentals | P0 | **Beginner concepts authored in Milestone 2, Draft.** Accounts/CLI, IAM, VPC and core service roles. | Add hands-on AWS console/CLI guides, billing guardrails and external review; never execute paid resources by default. |
| 4. ECR | P1 | Complete registry, policies/auth, immutable tags, lifecycle, scanning, replication, multi-arch, artifacts and signing map. | Lessons reference official docs and connect to ECS/EKS release labs. |
| 5. ECS | P1 | Close requested service operations and production topics (capacity, deployments, Service Connect, logging, exec, storage, security and cost). | Path modules, reproducible labs and incident scenarios cover key operational outcomes. |
| 6. Kubernetes fundamentals | P1 | **Independent sequence authored in Milestone 2, Draft.** Architecture/local clusters, workloads, networking/DNS, configuration/storage, scheduling, RBAC, scaling and diagnosis. | Add local Kind/Minikube lab with verified cleanup and broaden NetworkPolicy/CNI/CSI, upgrades, backup and DR. |
| 7. EKS | P1 | Complete EKS cluster lifecycle, identity, networking/add-ons, load balancing, storage, upgrades, observability and cost. | Version-aware content matrix, AWS/local exercises and tested incident links. |
| 8. Learning progression and assessment | P1 | Beginner placement, 10 named paths, assessment model, progress explanations, milestones and next-step recommendations. | Schema-checked paths; accessible quiz/scenario UI; correctness feedback and evidence language; local export. |
| 9. Labs and incident scenarios | P1 | Fill local and AWS lab coverage, capstones and incident catalogue; add safe failure simulation where reproducible. | Lab cost/cleanup validation; incident evidence source; acceptance criteria and rubrics. |
| 10. CI/CD and IaC | P2 | GitHub Actions, CodeBuild/CodePipeline, Terraform, CloudFormation/CDK, Helm/Kustomize, GitOps and rollout patterns. | End-to-end project briefs with local/static checks and explicit AWS costs. |
| 11. Security and DevSecOps | P2 | Threat modeling, image scan/SBOM/signing, least privilege, runtime hardening, admission and incident response. | Controls mapped to competencies and relevant tools/docs; safe sample policies. |
| 12. Observability and SRE | P2 | Metrics/logs/traces, Prometheus/Grafana/OpenTelemetry, SLOs, error budgets, incidents, DR and resilience. | Practical instrumented project with measurable SLI/SLO and failure exercise. |
| 13. Wider AWS container services | P2 | App Runner, Lightsail Containers and other requested service guides; complete architecture comparisons. | Trade-off pages cross-linked to chooser and cost estimator. |
| 14. Community and sustainability | P2 | Public roadmap, release notes/versioning, maintainers, external review workflow and contribution recognition. | Maintained ownership map and contribution templates. |

## Implementation guardrails

- Deliver one coherent slice at a time; do not add shallow topic stubs to inflate coverage.
- Keep existing URLs and content stable. Add redirects only if a route must change.
- Reuse the competency graph and content metadata; validate all new relationships.
- Prefer local learning when it teaches the outcome without AWS costs.
- Do not run AWS resources, deploy to Cloudflare, or send messages externally during repository implementation.
- Every technical page must state what was actually sourced, reviewed or run. Never upgrade a content status without the corresponding verification.
- Report tests that ran and tests blocked by environment or current branch state.

## First milestone

Keep the public lab catalogue aligned with published pages, publish the architecture and content roadmap documents, and implement the first explicit beginner foundation slice without changing the product's static architecture. The following slice should build the remaining Linux/networking prerequisites before adding more deployment complexity.
