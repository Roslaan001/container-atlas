# Container Atlas competency coverage audit

**Audit date:** 14 December 2026

**Repository:** branch feat/local-container-capstone
**Scope:** all competency YAML records, their graph relationships, competency references in content frontmatter, and existing learning/practice material.

## Executive summary

The existing graph contains 141 unique competencies across 16 domains. All competency IDs resolve to at least one content page, and prerequisite references resolve. This is a substantial foundation; there is no case for replacing the graph or expanding it indiscriminately.

The more important issue is unevenness in how competencies are made actionable. Only 31 of 141 competency records have explicit assessment_criteria, related_lessons, and related_paths fields. Page frontmatter (atlas.competencies) is the canonical link and provides broader coverage than the competency YAML fields alone show. Three competency records currently have a non-empty related_labs field; activity pages provide additional practice links. Across those page links, Kubernetes competencies have lessons but no mapped lab, practice, or incident page.

Coverage is strongest for AWS service operation and practical diagnosis. The main curriculum gaps are explicit, assessable outcomes for container isolation and Linux security controls; deeper Kubernetes internals and cluster networking; reliability objectives and incident learning; distributed systems behavior; observability beyond logs and metrics; supply-chain verification; performance investigation; and infrastructure lifecycle engineering. Existing documentation mentions some of these topics, but mention in a reference page does not yet establish a distinct competency with practice and assessment.

This audit recommends a small set of competency additions or refinements, with existing IDs reused wherever the outcome already exists. It does not add or rename competencies. The next step should be a focused graph and activity-mapping increment, followed by a few practical activities that validate the proposed gaps before any broad curriculum expansion.

## 1. Method and limits

The audit inspected all 16 files under content/competencies, parsed the YAML records, checked IDs and prerequisites, and scanned Markdown/MDX frontmatter for atlas.competencies references. It also reviewed relevant curriculum pages and searched for explicit coverage of the engineering topics listed in the platform roadmap.

The content mapping is determined by atlas.competencies on content pages. Competency-level related_lessons, related_paths, and related_labs fields are optional and incomplete, so their absence is not treated as proof that no related page exists. Conversely, a text mention of a topic is not counted as an assessed competency. This is a repository content audit; it does not claim that every exercise was executed or that AWS behavior was independently revalidated.

## 2. Existing competency inventory

| Domain | Count | Domain | Count |
|---|---:|---|---:|
| Architecture | 1 | Batch | 9 |
| Docker | 7 | ECR | 8 |
| ECS | 16 | EKS | 16 |
| Elastic Beanstalk | 5 | Fargate | 7 |
| FinOps | 6 | Foundations | 30 |
| Kubernetes | 7 | Lambda | 8 |
| Networking | 4 | Observability | 4 |
| ROSA | 6 | Security | 7 |
| **Total** | **141** | **Domains** | **16** |

### Graph and relationship checks

- 141 unique IDs were present; no duplicate IDs were found.
- All prerequisite references resolve to competency IDs in the inventory.
- All 141 competencies are referenced by at least one content page through atlas.competencies.
- The YAML model exposes assessment_criteria, related_lessons, related_paths, and related_labs, but those fields are populated on only 31 competencies for criteria, lessons, and paths, and on 3 competencies for labs.
- Content-page frontmatter is a stronger source of actual links than the optional competency YAML fields. The two representations should not be duplicated by hand.
- Four competencies have no declared prerequisites. The remaining graph is prerequisite-linked; no structural reason to alter those edges was found in this coverage pass.

### Content and practice coverage

The current pages provide at least one lesson/reference page for each competency. Activity coverage varies by domain:

| Domain | Competencies with a mapped practice, lab, or incident page |
|---|---:|
| Architecture | 1/1 |
| Batch | 3/9 |
| Docker | 4/7 |
| ECR | 4/8 |
| ECS | 6/16 |
| EKS | 8/16 |
| Elastic Beanstalk | 1/5 |
| Fargate | 2/7 |
| FinOps | 2/6 |
| Foundations | 8/30 |
| Kubernetes | 0/7 |
| Lambda | 5/8 |
| Networking | 1/4 |
| Observability | 3/4 |
| ROSA | 2/6 |
| Security | 3/7 |

These counts mean a page explicitly links to the competency and is classified as a practice, lab, or incident. They do not count every lesson's inline quiz, command example, or general explanatory content as an independent practical assessment. Some content pages cover multiple competencies, so the counts are not a count of unique activities.

## 3. Strengths to preserve

- **The graph is broad and connected.** The 141 existing IDs cover AWS container services, general foundations, security, networking, observability, and cost concerns. Existing prerequisite edges and role metadata are already useful for navigation.
- **AWS service coverage has practical depth.** ECS, EKS, Batch, Lambda, ECR, Fargate, ROSA, and Elastic Beanstalk have focused guides, operational scenarios, and incident material.
- **The foundations include real container behavior.** Existing competencies address processes and signals, namespaces and cgroup limits, image manifests and architecture, health checks, resource limits, and failure diagnosis. The local Docker/Finch lab and foundations capstone reuse these IDs rather than creating duplicates.
- **Some requested topics already exist in documentation.** Kubernetes architecture includes API server, etcd, scheduler, controllers, and kubelet at an introductory level; Gateway API and CNI appear in Kubernetes/EKS material; batch covers retries and idempotency; ROSA includes GitOps; and the architecture flow discusses recovery objectives, traces, and image signing. Those pages are useful foundations, but most do not yet have a distinct competency-to-practice path.
- **The progress model remains compatible.** The current four stored states and browser-local records can continue to support learning progress while the curriculum work improves practical evidence. This audit does not change progress state semantics.

## 4. Confirmed gaps and recommended treatment

| Area | Existing coverage | Confirmed gap | Recommended treatment |
|---|---|---|---|
| Container internals and Linux security | foundations.container.explain, foundations.namespaces.inspect, docker.oci.runtimes, Linux process/permission lessons, and Kubernetes security contexts | No outcome assesses the learner's ability to reason about capabilities, seccomp, LSM controls (AppArmor/SELinux), or the relationship between namespaces, cgroups, and runtime isolation. Overlay filesystems are explained in isolated references, not as an assessed competency. | Refine or add one intermediate Linux container-isolation competency. Reuse foundations.namespaces.inspect for namespace/cgroup inspection; keep filesystem layering under image competencies unless a distinct practical outcome emerges. Add a local inspect-and-harden exercise before splitting into several new IDs. |
| Kubernetes internals | kubernetes.architecture.local names the API server, etcd, scheduler, controllers, kubelet, and proxy; existing Kubernetes lessons cover workloads, storage, networking, scheduling, RBAC, and troubleshooting. | One beginner outcome combines a broad list of control-plane components and local-cluster setup. There are no mapped practical activities for any of the seven Kubernetes competencies, and no focused outcome for the reconcile loop, API extensions/operators, or the kubelet/CRI boundary. | Keep the current architecture ID and add an intermediate control-plane troubleshooting outcome only if a focused local scenario is authored. Map the existing seven Kubernetes competencies to a lab/practical activity before broadening the graph. |
| Networking | Four networking.* IDs emphasize AWS private subnets, endpoints, load balancers, and security groups. foundations.networking.* and Kubernetes/EKS pages cover DNS, CNI, pod/service paths, and Gateway API. | The graph does not separately assess general TCP/IP routing, Linux bridges/netns, packet filtering, network policy, or tracing a request across container and cluster layers. eBPF is not a defined learning outcome. | Add one transferable container-network troubleshooting competency only after a local network exercise defines evidence and acceptance criteria. Link it to existing networking and Kubernetes outcomes rather than making a second DNS or VPC competency. |
| Distributed systems and reliability | Existing incidents and service lessons cover deployment failure, retries in Batch, ECS circuit breakers, health checks, and recovery. Architecture content introduces RTO/RPO. | There is no cross-platform competency for timeout/retry budgets, backoff, idempotency beyond Batch, backpressure, failure isolation, or designing/operating SLI/SLO/error-budget practices. Postmortem and recovery material is not consistently assessed. | Define a compact reliability group: service objectives/indicators; safe retries and failure containment; recovery and incident review. Reuse Batch retry/idempotency competencies and ECS deployment circuit breaker competencies where those service-specific outcomes already apply. |
| Observability | Four competencies cover logs, container metrics, user-impact alarms, and correlating platform events. | No competency assesses trace instrumentation/context propagation, cardinality, useful telemetry design, or SLO-oriented alert quality. Existing architecture references to ADOT/X-Ray are not an instrument-and-diagnose exercise. | Add an observability-practice outcome for tracing and telemetry correlation, then consider an SLO/alert design outcome. Prefer the existing AWS CloudWatch/ADOT stack in the first activity; keep the concepts portable. |
| Supply-chain security | security.images.scan, security.images.pin, ECR scanning guidance, and image signing references exist. | The model has no independent outcome for provenance/SBOM interpretation, signature verification, or policy enforcement at deployment. Documentation mentions these controls, but does not currently connect them to a complete evidence-producing activity. | Extend the existing image security competency or add one supply-chain verification competency once a local verification exercise has defined trust, evidence, and failure cases. Do not create separate IDs for every tool. |
| Performance engineering | Competencies cover resource limits, CPU throttling, autoscaling, and Lambda cold starts. | No general outcome guides a learner from workload symptom to profiling, load/latency measurement, bottleneck diagnosis, and validated change. | Add a performance investigation competency mapped to existing resource and autoscaling IDs, backed by a reproducible local load/CPU or memory profiling exercise. |
| Infrastructure engineering | Existing pages include CloudFormation examples, EKS/ROSA GitOps guidance, and operational drift references. | There is no general competency for IaC state/change safety, drift, infrastructure testing, progressive delivery, or rollback decisions across container platforms. ROSA GitOps is product-specific and does not cover the full lifecycle. | Add a small infrastructure lifecycle competency set only after selecting a supported tool and reproducible example. Avoid a Terraform-specific competency if the learning outcome is provider-neutral; tool-specific material can sit in a related lesson. |

### Topics not recommended as new standalone competencies yet

- **OCI/CRI/runtime basics:** already represented by docker.oci.runtimes and its lesson. Deep implementation detail should be an extension of that outcome or a focused lesson, not a duplicate ID.
- **Kubernetes DNS, CNI, storage, scheduling, RBAC, and workload operations:** existing Kubernetes/EKS outcomes already cover these areas. The gap is practical mapping and depth, not a missing top-level topic.
- **Retries and idempotency:** present in AWS Batch competencies and lessons. A broader distributed-systems outcome should add cross-service transfer rather than duplicate the Batch-specific competency.
- **Image scanning and immutable deployment identity:** already represented by security/ECR competency and practice content. Extend toward provenance/signature verification instead of adding another generic image-hardening ID.
- **GitOps:** already represented in ROSA. A portable GitOps outcome may be warranted later, but first separate declarative delivery principles from ROSA-specific product knowledge and define a practical acceptance rubric.

## 5. Data model and graph recommendations

1. Keep the 141 stable IDs and current prerequisite graph. Add IDs only for the confirmed cross-cutting gaps above, after an exercise or assessment has a clear observable result.
2. Treat page-level atlas.competencies references as the canonical relation between content and competencies. Derive lesson, lab, incident, capstone, and Forge activity links from that relation where possible; do not hand-maintain a second list in related_* fields.
3. Keep competency assessment_criteria as the stable outcome rubric, but do not imply those criteria have been machine-tested just because text exists. The current 31 entries with explicit criteria can seed a consistent authoring format. Extend the rest in batches tied to learning activities.
4. Add graph validation for activity coverage and cross-links. Report unlinked competencies and unmapped activities as actionable warnings; avoid requiring every competency to have a cloud lab.
5. If evidence is added in future phases, retain its provenance (self-reported, locally evaluated, independently reviewed) separately from the competency's learning state. Browser-local assessment results are editable and cannot establish identity or professional accreditation.

## 6. Prioritized implementation roadmap

| Priority | Work | Complexity | Dependencies / acceptance signal |
|---|---|---|---|
| P0 | Normalize competency metadata generation and validate competency-to-content links. Use frontmatter as canonical input and produce coverage reports. | Medium | No ID migration; all 141 IDs and existing content links remain intact; checks identify broken or missing mappings. |
| P0 | Add practical activity links for existing Kubernetes outcomes, starting with a local manifest deployment and troubleshooting lab. | Medium | Local kind/Minikube or static manifest path, clear cost-free setup/cleanup, mapped competencies, validation instructions. |
| P1 | Add a local Linux isolation/security investigation linked to existing container and security competencies. | Medium | Evidence for namespace/cgroup/security-context behavior; no privilege escalation or hosted code execution. |
| P1 | Build one cross-cutting reliability/observability scenario using logs, metrics, traces or simulated traces, recovery objectives, and a post-incident explanation. | Medium/Large | Deterministic reproduction, explicit rubric, no cloud resources launched by the site. |
| P1 | Add a local supply-chain verification and performance investigation exercise. | Medium/Large | Tool/version assumptions documented; output/evidence is inspectable; local validators do not claim AWS verification. |
| P2 | Expand platform-neutral infrastructure lifecycle and distributed-systems learning once exercises establish the boundary between general and AWS-specific skills. | Large | Avoid duplicating CloudFormation/Terraform/ROSA material; require a practical capstone and reviewed rubric. |

## 7. Security and operational notes

- This audit makes no changes to the execution model. Local exercises must remain opt-in and run only on the learner's machine. Do not run arbitrary learner code in the website or the primary application process.
- Do not add AWS credentials, private repository contents, terminal transcripts containing secrets, or sensitive infrastructure details to browser-local progress/evidence records.
- related_labs cannot be interpreted as the whole activity graph; page-level competency links are canonical. Coverage tooling should inspect all applicable page types, including practice, incident, lab, capstone, and Forge scenario content.
- The competency graph and progress records do not attest to learner identity. A score or local validator result should state precisely what it evaluated.
- Documentation mentions of AWS Signer, ADOT, recovery objectives, or GitOps establish topical reference coverage only. They do not establish that those examples were tested in AWS or that a learner has demonstrated the skill.

## 8. Audit conclusion

Keep the competency graph and preserve all 141 IDs. The immediate return is to connect existing Kubernetes competencies to practical work and improve the consistency of evidence criteria and activity links. Curriculum expansion should then be limited to the cross-cutting gaps confirmed here, with one practical artifact per proposed competency before adding more nodes. This closes the gap between a broad AWS container reference and a transferable engineering curriculum without inflating the graph or rewriting working content.
