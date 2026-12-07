# Container Atlas gap analysis

Audit date: 2026-12-07. “Present” means visible in the repository, not independently re-verified against AWS. “Partial” means useful existing coverage that does not yet meet the breadth or workflow in the product brief. The browser-access tools could not inspect the live site.

| Requirement area | Classification | Evidence and gap |
|---|---|---|
| Existing application and static content architecture | Existing and functional | Astro + Starlight, structured `content/docs`, CI build and static Cloudflare deployment. Live behavior unverified. |
| Three conceptual layers | Existing but incomplete | Knowledge, learning and engineering functions exist, but there are no explicit product layer landing pages, shared content relationships or layer-specific navigation. |
| Foundations: cloud models, AWS global infrastructure, IAM, core AWS services | Existing but incomplete | First AWS lab and supporting IAM/networking material exist. Not an ordered cloud/AWS beginner curriculum. |
| Linux, shell, processes, permissions and administration | Missing | No dedicated Linux section or progression. |
| Networking fundamentals, IP/subnetting, DNS, TCP/UDP, HTTP(S), TLS | Existing but incomplete | Container/AWS networking material exists; explicit prerequisite sequence and breadth are missing. |
| Git, YAML/JSON, application architecture | Missing or thin | Examples appear in content; no complete, sequenced beginner module. |
| Docker/container fundamentals | Existing but incomplete | Container model, images, layers/platforms, Dockerfile optimization and diagnostics exist. Docker CLI, networking, volumes, Compose and runtime standards need broader lessons. |
| AWS core infrastructure | Existing but incomplete | VPC, IAM, load balancing, storage, logs and cost are present in service context. Several foundational concepts and operations lack standalone lessons. |
| Amazon ECR | Existing and useful; partial breadth | Registry, pull failures, scanning, encryption, lifecycle, cache, replication and immutable image lab exist. Signing, verification, OCI artifacts, multi-architecture and detailed cross-account flows need curriculum mapping. |
| Amazon ECS | Existing and useful; partial breadth | Architecture, task roles, networking, deployments, scaling, capacity, production, troubleshooting, Express/Gateway and labs exist. FireLens, Service Connect, ECS Anywhere/Managed Instances and full reference breadth need review. |
| Kubernetes independent of EKS | Missing as a coherent course | Kubernetes-related concepts appear in EKS pages, but no independent Kubernetes navigation/domain or ordered fundamentals path. |
| Amazon EKS | Existing and useful; partial breadth | Workloads, networking, Auto Mode, identity, storage, autoscaling, upgrades and labs exist. Need explicit version matrix and complete requested administration/security/operations map. |
| Wider AWS container ecosystem | Existing but incomplete | Lambda, Batch, Beanstalk and ROSA have substantive content; App Runner and Lightsail Containers are missing. |
| CI/CD and IaC | Existing but incomplete | GitOps/pipeline examples appear in service content and labs; no broad course spanning GitHub Actions, CodeBuild/CodePipeline, Terraform, CloudFormation and CDK. |
| Security and DevSecOps | Existing but incomplete | IAM/secrets/non-root/image scan/practices exist. Missing structured threat model, SBOM, signing, runtime tools, admission policy and incident response curriculum. |
| Observability and SRE | Existing but incomplete | CloudWatch observability and selected practices/incidents exist. Missing Prometheus/Grafana/OpenTelemetry, SLIs/SLOs, error budgets, incident management, DR and chaos engineering sequence. |
| Beginner onboarding and placement | Missing | No experience questionnaire or route recommender. Beginner notes exist. |
| Ten named learning paths | Existing but incomplete | Seven role views and eight service roadmaps exist. No ten named learning tracks with descriptions, prerequisites, duration, module completion and assessments. |
| Prerequisite mapping | Existing and functional | Competency graph, prerequisites and topological path ordering are implemented. Coverage breadth is incomplete. |
| Learning progress | Existing and functional | Browser-local progress has four states and import/export. Does not sync, store assessment evidence or prove competency. |
| Knowledge assessments | Missing | No general quiz/scenario/YAML/command assessment model. Incident investigation choice is narrower. |
| Practical competency assessments | Existing but incomplete | Labs and incident decision exercises exist. No common evidence submission rubric or explicit verification outcome. |
| Search, glossary, command references | Existing but incomplete | Pagefind search is configured in Starlight. No glossary or dedicated command reference found. |
| Capstone projects | Missing as a structured product | Projects can be built from labs, but no published progressive capstone catalogue and assessment rubrics. |
| Guided labs and local alternatives | Existing but incomplete | 14 published lab pages and 12 lab directories; AWS labs have safety controls. Local equivalents and a complete service/skill matrix are uneven. |
| Incident library | Existing and useful; partial breadth | 17 incidents, staged investigation, evidence metadata and generated table. Requested incident catalogue is larger. |
| Failure simulation | Existing but incomplete | Local reproductions and evidence scripts exist; no unified index of deliberately broken starter environments. |
| Service selection | Existing but incomplete | Tested rule-based chooser and written guide exist. Not all requested service pairs or decision criteria are covered. |
| Cost estimator | Existing and useful; partial confidence | Detailed model and dated price snapshot exist. Improve visible assumptions, source links/freshness and estimate-vs-bill language. |
| Content accuracy and trust | Existing and strong; needs extension | Status, review date, sources, tested versions and known limitations exist. No `deprecated` status or generalized service/version compatibility matrix. |
| Accessibility, mobile, performance, SEO | Existing but incomplete | Starlight, responsive CSS, semantic/ARIA interactions, meta tags and static output. No automated a11y run or live-device validation found. |
| Community and sustainability | Existing but incomplete | README, CONTRIBUTING, CODE_OF_CONDUCT, SECURITY, issues, PR template, CI and ADRs exist. Public roadmap, release notes/versioning and ownership/reviewer process missing. |
| Testing and deployment | Existing but incomplete at audit | CI includes content/tests/build/links/built tests. Local suite: content passes, 225 tests pass, 2 lab expectation tests fail due to new working-tree labs. Build not reached. |

## Dependencies and sequencing

- Explicit Linux and networking foundations should precede Docker and cloud deployment lessons.
- Docker, registry and AWS identity/network basics should precede ECS and EKS labs.
- Kubernetes basics should be a standalone curriculum before managed EKS features.
- Content model extensions should remain additive and keep existing frontmatter valid.
- Assessments should attach to competencies and reuse canonical lessons rather than duplicating explanations.
- Progress stays local unless a new ADR and concrete learner requirement justify a backend.
- AWS labs require explicit learner authorization to run; repository validation should not provision resources.
