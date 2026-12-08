# Container Atlas comprehensive gap matrix

**Source of truth for remaining requirements.** Snapshot: PR #49 branch `bfc9099`, 7 December 2026. Status describes repository evidence, not an assumption that a topic is complete because a page exists. “Partial” means some usable content or structure exists but depth, verification, practice or integration is missing. “Needs Review” means current vendor/version status or adequacy has not been independently verified for this audit. Priority follows the definitions in the user’s audit brief.

Evidence paths are representative, not exhaustive. The existing PR #49 beginner lessons are draft and are identified as such where relevant. Local uncommitted files are excluded.

## Knowledge layer — foundations and AWS

| Requirement ID | Topic/capability | Current status | Evidence | Missing work / dependency | Priority | Verification criteria |
|---|---|---|---|---|---|---|
| K-FND-001 | Computer and operating-system fundamentals | Missing | No dedicated canonical lesson identified | Explain CPU, memory, storage, kernel/process and user-space model; precedes Linux | P1 | Beginner lesson and checked concept exercise |
| K-FND-002 | Linux architecture | Partial | `content/docs/foundations/linux-administration.md` (draft) | Kernel, user space, init/systemd, packages and device model need coherent depth | P1 | Learner diagrams process and boot responsibilities |
| K-FND-003 | Filesystem hierarchy | Partial | `linux-cli.md`, `linux-administration.md` (draft) | Explain common paths and safe navigation with hands-on task | P1 | Exercises correctly locate config, logs, home and temporary files |
| K-FND-004 | Shell and command-line fundamentals | Partial | `linux-cli.md` (draft) | Quoting, pipes, redirection, globbing, exit status and command discovery need practice | P1 | Local command exercise with expected output |
| K-FND-005 | Users and groups | Partial | `linux-administration.md` (draft) | Add identity/group operations and safe examples | P1 | Learner explains effective user and group membership |
| K-FND-006 | File permissions and ownership | Partial | `linux-permissions.md` (draft) | Include umask, special bits and ownership troubleshooting | P1 | Permission tasks verified in local disposable environment |
| K-FND-007 | Processes and signals | Partial | `linux-processes.md` (draft) | Practice process inspection, foreground/background and signal handling | P1 | Learner diagnoses and safely stops a sample process |
| K-FND-008 | Services and systemd | Partial | `linux-administration.md` (draft) | No complete service lifecycle / unit / journal practice shown | P1 | Commands and outputs checked on stated Linux distribution |
| K-FND-009 | Package management | Partial | `linux-administration.md` (draft) | Explain distro-specific package managers, updates and provenance | P2 | Examples identify distribution/version and safe update behavior |
| K-FND-010 | Environment variables | Partial | `applications-and-rest-apis.md`, shell lessons | Distinguish shell, process and application configuration; secure examples | P1 | Learner sets, inspects and scopes a variable without leaking secrets |
| K-FND-011 | Shell scripting | Partial | `shell-scripting.md` (draft) | Add robust input, quoting, exit codes, traps and idempotency exercise | P1 | Script passes documented local checks |
| K-FND-012 | SSH | Missing | No dedicated SSH foundation lesson identified | Keys, host verification, agent, permissions, troubleshooting | P2 | Local SSH configuration walkthrough, no real credentials |
| K-FND-013 | Logs and system troubleshooting | Partial | Linux lessons and `diagnose-container-failures.md` | Host logs, journal, log levels and evidence workflow need practical guide | P1 | Scenario resolves from logs using documented sequence |
| K-FND-014 | CPU, memory and disk management | Partial | `linux-processes.md` | Disk usage/inodes, memory pressure, CPU and safe diagnostic tools need coverage | P1 | Learner distinguishes capacity from process-level cause |
| K-NET-001 | Networking fundamentals | Partial | `networking-model.md` (draft) | Complete end-to-end packet journey and local practice | P1 | Learner traces request from client to service |
| K-NET-002 | OSI and TCP/IP models | Partial | `networking-model.md` (draft) | Explain practical mapping without implying exact layer equivalence | P2 | Scenario maps observed fault to likely layer |
| K-NET-003 | IPv4 | Partial | `ip-addresses-and-subnets.md` (draft) | Expand address structure, loopback, link-local, private and special ranges | P1 | Address classification exercise has explained answers |
| K-NET-004 | IPv6 | Missing | No focused IPv6 lesson identified | Address notation, prefixes, local/link-local, routing and AWS context | P2 | Learner parses address and identifies common operational implications |
| K-NET-005 | CIDR and subnetting | Partial | `ip-addresses-and-subnets.md` (draft) | More practice with boundaries, usable ranges and AWS subnet allocation | P1 | Exercises checked against reference calculations |
| K-NET-006 | Public and private IP addressing | Partial | `ip-addresses-and-subnets.md` (draft) | Explain address assignment, reachability and cloud public-IP behavior | P1 | Learner predicts reachability from route and address facts |
| K-NET-007 | DNS | Partial | `dns-http-tls.md` (draft) | Resolver/authoritative path, records, caching and diagnostic exercise | P1 | Learner interprets `dig` output and isolates DNS fault |
| K-NET-008 | TCP | Partial | `networking-model.md` (draft) | Handshake, state, retransmission and troubleshooting detail | P1 | Learner distinguishes connection refusal, timeout and reset |
| K-NET-009 | UDP | Partial | `networking-model.md` (draft) | Datagrams, tradeoffs, DNS example and limits of delivery guarantees | P2 | Learner selects transport and interprets capture/log evidence |
| K-NET-010 | Ports and sockets | Partial | `networking-model.md` (draft) | Listening vs remote ports, socket inspection and binding practice | P1 | Local exercise identifies listening process and address |
| K-NET-011 | HTTP | Partial | `dns-http-tls.md` (draft) | Methods, status, headers, body and practical request inspection | P1 | Learner explains a captured request/response |
| K-NET-012 | HTTPS and TLS | Partial | `dns-http-tls.md` (draft) | Trust chain, hostname validation, SNI and certificate troubleshooting | P1 | Learner diagnoses safe sample certificate cases |
| K-NET-013 | Firewalls | Missing | No dedicated firewall lesson identified | Host vs cloud firewall, statefulness and packet flow | P1 | Learner resolves a simulated blocked connection |
| K-NET-014 | Routing | Partial | VPC and networking lessons | Route selection, default routes and troubleshooting need explicit foundation | P1 | Learner computes route choice for example destinations |
| K-NET-015 | NAT | Partial | VPC and network content | Distinguish translation from routing; inbound/outbound and AWS cost/scope | P1 | Diagram and traffic exercise explain direction and limits |
| K-NET-016 | Load balancing | Partial | AWS ELB/service pages | General layer 4/7 concepts, health checks and failure scenarios | P2 | Learner selects signal and explains target health |
| K-NET-017 | Network troubleshooting | Partial | `diagnose-container-failures.md` (draft) | Host-to-DNS-to-route-to-policy-to-process sequence needs runnable lab | P1 | Learner narrows fault using evidence and no guesswork |
| K-AWS-001 | Cloud computing and service models | Partial | `cloud-computing.md` (draft) | Add responsibility boundaries and practical workload mapping | P1 | Learner classifies scenario with tradeoffs |
| K-AWS-002 | AWS Regions and Availability Zones | Partial | `aws-accounts-and-cli.md` (draft) | Global/local resources, AZ identifiers and failure-domain diagram | P1 | Learner identifies scope and resilient placement |
| K-AWS-003 | AWS accounts and Console | Partial | `aws-accounts-and-cli.md` (draft) | Account boundary, safe navigation, billing/security setup checklist | P1 | Learner can identify account/Region and avoid wrong-account action |
| K-AWS-004 | AWS CLI and profiles | Partial | `aws-accounts-and-cli.md` (draft) | Install/configure, profile selection, pagination/output and safe identity check | P1 | Local/mock or read-only command exercise, no credentials committed |
| K-AWS-005 | IAM users, roles and policies | Partial | `aws-iam-basics.md` (draft) | Policy evaluation, trust vs permissions, least privilege and practical policy reading | P1 | Learner explains allow/deny for scenarios |
| K-AWS-006 | STS and temporary credentials | Partial | IAM lesson | Session lifecycle, role assumption and identity chain need explicit practice | P1 | Learner traces principal and credential source |
| K-AWS-007 | VPC architecture | Partial | `aws-vpc-basics.md` (draft) | Diagram and route/attachment walkthrough | P1 | Learner constructs request path in sample VPC |
| K-AWS-008 | Subnets, route tables, gateways | Partial | `aws-vpc-basics.md` (draft) | Separate route selection, IGW/NAT roles and subnet route exercise | P1 | Learner predicts traffic path from routes |
| K-AWS-009 | Security groups and network ACLs | Partial | VPC/network docs | Direction/statefulness/rule evaluation comparison and troubleshooting | P1 | Learner determines which rule blocks flow |
| K-AWS-010 | EC2 | Partial | `aws-core-services.md` (draft), service docs | Instance lifecycle, AMI, user data, metadata and operations need progression | P1 | Learner chooses instance responsibility and inspects safe example |
| K-AWS-011 | EBS | Partial | AWS core/storage content | Volume lifecycle, AZ scope, snapshots and attachment troubleshooting | P2 | Learner selects appropriate block storage scenario |
| K-AWS-012 | EFS | Partial | AWS core/storage and ECS | Shared file model, mount targets, permissions and costs | P2 | Learner explains mount path and access controls |
| K-AWS-013 | S3 | Partial | `aws-core-services.md` (draft) | Object model, access, versioning, encryption and lifecycle exercise | P1 | Learner distinguishes object storage from mounted filesystem |
| K-AWS-014 | Elastic Load Balancing | Partial | ECS/EKS service docs | General ALB/NLB selection and health-check foundations | P2 | Learner maps workload and health signals to LB type |
| K-AWS-015 | CloudWatch | Partial | Observability docs | Logs, metrics, alarms and cost/query practice | P1 | Learner finds a signal and configures a useful example alarm |
| K-AWS-016 | CloudTrail | Partial | Security and AWS service docs | Event history vs data events, retention and investigation exercise | P2 | Learner identifies actor/action/resource from sample event |
| K-AWS-017 | Systems Manager | Missing | No coherent foundation lesson identified | Session Manager, inventory/patch use and permission boundaries | P2 | Learner selects safe access path and identifies prerequisites |
| K-AWS-018 | Secrets Manager | Partial | ECS/EKS secrets pages | Rotation, retrieval, injection and cost/permissions distinctions | P1 | Learner selects secret source and avoids image/environment leakage |
| K-AWS-019 | Parameter Store | Partial | ECS/EKS configuration | Parameter types, SecureString/KMS and selection tradeoffs | P2 | Learner compares with Secrets Manager for scenarios |
| K-AWS-020 | KMS | Partial | Encryption/security pages | Key policy vs IAM policy, grants and envelope concept | P2 | Learner traces authorization and encryption boundaries |
| K-AWS-021 | Billing, pricing and budgets | Partial | `content/docs/cost/`, `pricing.astro` | Explain estimates vs invoice, alerts/quotas and beginner-safe budget setup | P1 | User can identify assumptions and cost stop/cleanup steps |

### Additional individually tracked foundations requirements

| Requirement ID | Topic/capability | Current status | Evidence | Missing work / dependency | Priority | Verification criteria |
|---|---|---|---|---|---|---|
| K-FND-015 | Linux networking commands | Partial | Draft Linux CLI/network lessons | Add `ip`, `ss`, `getent`, `curl` and route/DNS exercises with safe expected observations | P1 | Learner gathers evidence from a local host and identifies each command's scope |
| K-FND-016 | Linux signal handling | Partial | `linux-processes.md` (draft) | Teach common signals and graceful vs forced termination explicitly | P1 | Learner chooses safe signal and explains process outcome |
| K-FND-017 | Linux package repository trust | Missing | No dedicated subtopic identified | Explain signed repositories, updates and package provenance | P2 | Learner identifies repository and update risks in example |
| K-NET-018 | OSI model | Partial | `networking-model.md` (draft) | Give an independently understandable layer model and limits of the mnemonic | P2 | Learner maps a fault symptom to likely OSI layer |
| K-NET-019 | TCP/IP model | Partial | `networking-model.md` (draft) | Teach Internet/link/application mapping and relationship to OSI separately | P2 | Learner explains a packet path using TCP/IP terms |
| K-NET-020 | IPv4 private and special-use ranges | Partial | `ip-addresses-and-subnets.md` (draft) | Include RFC1918, loopback, link-local and public routability concepts | P1 | Learner classifies representative addresses |
| K-NET-021 | IPv6 dual-stack routing and firewall implications | Missing | No dedicated lesson identified | Explain how IPv6 changes address assignment, routes, firewall assumptions and AWS subnet design | P2 | Learner identifies an IPv4-only assumption in a dual-stack scenario |
| K-NET-022 | Security group behavior | Partial | AWS VPC/network pages | Explain stateful allow rules, ENI association and effective traffic path | P1 | Learner evaluates inbound/outbound connection in a diagram |
| K-NET-023 | Network ACL behavior | Missing | No focused lesson identified | Explain stateless subnet filter, ephemeral return ports and rule order | P2 | Learner identifies return-traffic failure in a sample flow |
| K-AWS-022 | IAM users | Partial | AWS IAM draft lesson | Explain human identity, long-term credential risks and alternatives | P1 | Learner chooses role/federation for a stated use case |
| K-AWS-023 | IAM roles and trust policies | Partial | AWS IAM draft lesson | Separate trust policy from permission policy with assume-role exercise | P1 | Learner traces principal trust and resulting permissions |
| K-AWS-024 | Route tables | Partial | VPC draft lesson | Teach longest-prefix routing and route association independently | P1 | Learner selects matching route for test destinations |
| K-AWS-025 | Internet gateway | Partial | VPC draft lesson | Explain attachment and route requirement; distinguish from public IP assignment | P1 | Learner identifies missing component in inbound reachability case |
| K-AWS-026 | NAT gateway | Partial | VPC/cost pages | Explain outbound translation, placement, routing and hourly/data charges | P1 | Learner traces private-subnet egress and estimates cost inputs |
| K-AWS-027 | EBS volume and snapshot behavior | Partial | AWS core-storage content | Explain AZ scope, attachment, snapshot and lifecycle details | P2 | Learner selects a block-storage design and recovery path |
| K-AWS-028 | S3 object and bucket access | Partial | AWS core services lesson | Add bucket/object scope, policy layers, encryption and public access controls | P1 | Learner diagnoses access from sample policy evidence |
| K-AWS-029 | CloudWatch logs and metrics | Partial | Observability docs | Distinguish data types, retention, dimensions and cost | P1 | Learner queries a sample signal and explains retention/charges |
| K-AWS-030 | CloudTrail management and data events | Partial | Security/AWS pages | Explain event history, trail, data-event selection and cost implications | P2 | Learner identifies missing event coverage in an investigation |
| K-AWS-031 | AWS Budgets alerts and actions | Partial | `cost/budgets.md` | Teach alert lag, thresholds, delivery and limits of budget controls | P1 | Learner sets a safe example alert and explains it is not a hard spend cap |

## Knowledge layer — containers and AWS container services

| Requirement ID | Topic/capability | Current status | Evidence | Missing work / dependency | Priority | Verification criteria |
|---|---|---|---|---|---|---|
| K-DKR-001 | Containers versus virtual machines | Partial | `docker/architecture-and-cli.md` (draft) | Validate isolation explanation and practical comparison | P1 | Diagram and scenario check accurately describe tradeoffs |
| K-DKR-002 | Docker architecture and Engine | Partial | `docker/architecture-and-cli.md` (draft) | Daemon/client/API and remote context explanation needs hands-on check | P1 | Learner traces command to container creation |
| K-DKR-003 | Docker CLI | Partial | `docker/architecture-and-cli.md` (draft) | Compose command reference and safe inspection sequence | P1 | Learner completes inspect/list/exec/log sequence locally |
| K-DKR-004 | Images and containers | Partial | Docker lessons | Distinguish immutable image from mutable runtime state in practice | P1 | Learner builds, starts, inspects and removes disposable container |
| K-DKR-005 | Dockerfiles | Partial | `docker/build-and-image-design.md` (draft) | Instruction-by-instruction exercises and build failure diagnosis | P1 | Build a sample image and explain instructions |
| K-DKR-006 | Image layers | Partial | Docker build/image lesson | Demonstrate layer cache and filesystem history accurately | P1 | Learner observes layer change after controlled edit |
| K-DKR-007 | Build context | Partial | Docker build/image lesson | `.dockerignore`, context size and secret exclusion lab | P1 | Learner detects/removes unwanted build context data |
| K-DKR-008 | Build cache | Partial | Docker build/image lesson | Cache invalidation and reproducibility example | P1 | Learner explains cache hit/miss from build output |
| K-DKR-009 | Multi-stage builds | Partial | Docker build/image lesson | Complete runnable sample, artifact transfer and image comparison | P1 | Learner builds runtime-only final stage |
| K-DKR-010 | Tags and versioning | Partial | Docker image lessons | Mutable tag risks, digest pinning and release convention | P1 | Learner distinguishes tag from content digest |
| K-DKR-011 | Container networking | Partial | `docker/networking-and-service-discovery.md` (draft) | Published local practical connectivity exercise missing | P1 | Learner diagnoses name/port/network binding issue |
| K-DKR-012 | Volumes and bind mounts | Partial | `docker/storage-and-compose.md` (draft) | Persistence, ownership, lifecycle and safe mount exercise | P1 | Data persistence verified after container recreation |
| K-DKR-013 | Environment variables | Partial | Docker and foundations lessons | Config vs secret, defaults and inspection pitfalls | P1 | Learner configures sample app without baking secret in image |
| K-DKR-014 | Health checks | Partial | `docker/run-and-diagnose.md` (draft) | Timing, command semantics and runtime health behavior lab | P1 | Learner distinguishes running from healthy |
| K-DKR-015 | Resource limits | Partial | Docker run/diagnose content | CPU/memory limit behavior and host OS caveats | P2 | Controlled local test demonstrates observed limit |
| K-DKR-016 | Container logs | Partial | Docker run/diagnose content | stdout/stderr model, driver implications and troubleshooting | P1 | Learner locates logs and identifies application vs runtime failure |
| K-DKR-017 | Docker Compose | Partial | `docker/storage-and-compose.md` (draft) | Runnable multi-service stack, health/readiness and cleanup | P1 | Compose app starts, validates dependencies and tears down cleanly |
| K-DKR-018 | Multi-container applications | Partial | Compose lesson | Service discovery, shared networks, config and failure isolation | P1 | Learner diagnoses one broken service in local stack |
| K-DKR-019 | Image optimisation | Partial | `docker/security-and-optimisation.md` (draft); existing evidence | Consolidate tested reproduction, size/security tradeoffs and repeatable benchmark | P1 | Reproducible before/after result with versioned environment |
| K-DKR-020 | Multi-platform images | Partial | `docker/oci-and-runtimes.md` (draft) | Buildx manifest inspection and emulation/native caveats | P2 | Learner inspects architecture manifest and selects target |
| K-DKR-021 | OCI specifications | Partial | `docker/oci-and-runtimes.md` (draft) | Explain image/runtime/distribution specs and interoperability limits | P2 | Learner maps OCI artifacts to actual toolchain |
| K-DKR-022 | containerd and CRI-O | Partial | OCI/runtimes lesson | Explain Kubernetes CRI role and avoid treating runtime as Docker Engine | P2 | Learner diagnoses runtime layer using accurate terminology |
| K-DKR-023 | Container security | Partial | `docker/security-and-optimisation.md` (draft), security docs | Non-root, capabilities, secrets, scanning and supply chain need structured hands-on exercise | P1 | Security lab verifies controls and findings |
| K-DKR-024 | Docker troubleshooting | Partial | `docker/run-and-diagnose.md` (draft) | Publish reproducible broken-container tasks with expected diagnostics | P1 | Learner resolves at least startup, port and health-check faults |
| K-ECR-001 | Private/public registries and repositories | Partial | `content/docs/ecr/` | Clarify selection, access and public/private behavior | P1 | Learner identifies repository scope and access model |
| K-ECR-002 | ECR auth and permissions | Partial | ECR docs and incident | End-to-end credential helper/CLI and role troubleshooting exercise | P1 | Pull/push permissions explained via identity/policy evidence |
| K-ECR-003 | Tags, immutability and retention | Partial | Lifecycle and immutable-image lab | Tie immutable tag, digest and lifecycle policy behavior | P1 | Lab assertions prove retention and tag behavior |
| K-ECR-004 | Image scanning and Inspector | Partial | `ecr/image-scanning-and-compliance.md` | Verify current scanning modes, findings flow, limits and remediation | P1 | Dated official references and reproducible non-production example |
| K-ECR-005 | Cross-account access | Partial | ECR security content | Principal/repository policy and registry auth path practice | P2 | Learner diagnoses denied cross-account pull |
| K-ECR-006 | Cross-Region replication | Partial | `ecr/cross-region-replication.md` | Add failure, encryption and cost considerations | P2 | Architecture exercise covers replication policy and destination |
| K-ECR-007 | Pull-through cache | Partial | `ecr/pull-through-cache.md` | Validate supported upstreams/behavior and operational caveats | P2 | Current official documentation references and testable steps |
| K-ECR-008 | Multi-architecture, OCI artifacts, signing and SBOM | Partial | ECR and security pages | Complete supply-chain flow and compatibility/version requirements | P1 | Learner verifies artifact/signature and understands trust root |
| K-ECR-009 | ECR cost and troubleshooting | Partial | Cost/ECR pages and image-pull incident | Storage/transfer assumptions and systematic auth/network diagnosis | P2 | Scenario separates authorization, DNS, endpoint and image errors |
| K-ECS-001 | ECS control plane, clusters, tasks, definitions and services | Partial | `content/docs/ecs/` | Deepen lifecycle and reconciliation model with canonical diagram | P1 | Learner traces desired vs running task state |
| K-ECS-002 | EC2 launch type and Fargate | Partial | ECS/Fargate pages | Explicit operational/cost/network comparison and exercise | P1 | Learner selects launch model with documented assumptions |
| K-ECS-003 | Capacity providers and autoscaling | Partial | `ecs/capacity-providers.md`, autoscaling | Validate current managed capacity options and end-to-end scale flow | P1 | Learner traces service demand to capacity action |
| K-ECS-004 | ECS Managed Instances | Partial | No complete dedicated curriculum path identified; [current official guide](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/ManagedInstances.html) exists | Build service explanation and verify Region/feature/operational boundaries and price assumptions from current AWS sources | P2 | Dated source review and tested feature-specific tutorial |
| K-ECS-005 | ECS deployments, rolling and blue/green | Partial | `ecs/deployments.md` | Make deployment controller/rollback signals and tradeoffs explicit | P1 | Learner predicts rollout and rollback from task/health state |
| K-ECS-006 | Load balancing and service discovery | Partial | ECS networking, gateway and service pages | Explain Cloud Map/Service Connect/LB boundaries and failure diagnosis | P1 | Learner selects discovery and ingress pattern for scenario |
| K-ECS-007 | Networking modes and VPC integration | Partial | `ecs/networking.md` | Add packet-flow troubleshooting, address limits and security-group rules | P1 | Lab proves expected connectivity and fault localization |
| K-ECS-008 | EFS, storage and task lifecycle | Partial | ECS and storage pages | Mount permissions, lifecycle and failure modes need lab | P2 | Learner explains persistence and mount failure resolution |
| K-ECS-009 | Task/execution roles, secrets and ECS Exec | Partial | `ecs/security-iam.md` | Explicit principal boundaries, encryption, exec prerequisites/audit | P1 | Least-privilege review exercise passes stated criteria |
| K-ECS-010 | Logging, FireLens and Container Insights | Partial | ECS/observability pages | Current feature setup, cost and troubleshooting pathway | P2 | Learner follows logs/metrics from task to destination |
| K-ECS-011 | Health checks, troubleshooting and production operations | Partial | `ecs/troubleshooting.md`, readiness content, incidents | Link operational signals, safe diagnosis and incident prevention | P1 | ECS incident lab has repeatable symptoms and remediation checks |
| K-ECS-012 | ECS Anywhere | Needs Review | No dedicated topic evidence identified | Review current AWS support/positioning and fit before deciding coverage | P3 | Official service-status review and include/defer decision |
| K-ECS-013 | ECS security, reliability and cost | Partial | Production/security/cost content | Tie service controls to threat model, AZ resilience and transparent estimator inputs | P1 | Architecture rubric checks security, availability and cost assumptions |

### Additional individually tracked Docker requirements

| Requirement ID | Topic/capability | Current status | Evidence | Missing work / dependency | Priority | Verification criteria |
|---|---|---|---|---|---|---|
| K-DKR-025 | Container image state | Partial | Docker lessons (draft) | Explain image immutability, content addressing and difference from writable container layer | P1 | Learner inspects image identity and runtime writable layer |
| K-DKR-026 | Container lifecycle and exit codes | Partial | `docker/run-and-diagnose.md`, foundation lifecycle content | Connect entrypoint, command, PID 1, stop signal and exit status | P1 | Learner diagnoses immediate exit and graceful stop behavior |
| K-DKR-027 | Container network modes | Partial | Docker networking lesson | Cover bridge, host/none and port publishing separately with platform caveats | P2 | Learner predicts reachability for a local network-mode scenario |
| K-DKR-028 | Container filesystem and mount ownership | Partial | Docker storage lesson | Demonstrate user IDs, file ownership and read-only mounts | P1 | Learner resolves permission failure without running as root by default |
| K-DKR-029 | Docker Compose health and dependency readiness | Partial | Compose lesson (draft) | Distinguish start order from readiness and service health | P1 | Multi-container app recovers when dependency starts slowly |
| K-DKR-030 | OCI image, runtime and distribution specifications | Partial | `docker/oci-and-runtimes.md` | Track image/runtime/distribution requirements independently and cite OCI sources | P2 | Learner matches tools and artifacts to each specification |
| K-DKR-031 | containerd architecture | Partial | OCI/runtimes lesson | Explain CRI integration, containerd components and common CLI inspection limits | P2 | Learner locates the relevant runtime layer from diagnostic evidence |
| K-DKR-032 | CRI-O architecture | Partial | OCI/runtimes lesson | Explain Kubernetes-focused runtime and OCI compatibility without conflating with Docker Engine | P3 | Learner compares runtime responsibilities accurately |

## Knowledge layer — Kubernetes, EKS and wider AWS ecosystem

| Requirement ID | Topic/capability | Current status | Evidence | Missing work / dependency | Priority | Verification criteria |
|---|---|---|---|---|---|---|
| K-K8S-001 | Kubernetes architecture/control plane/nodes | Partial | `kubernetes/architecture-and-local-clusters.md` (draft) | Validate versioned component roles and local cluster walkthrough | P1 | Learner traces API object reconciliation |
| K-K8S-002 | API server, etcd, scheduler, controller manager | Partial | Architecture lesson | Each component needs failure/evidence mapping and correct scope | P1 | Scenario correctly maps symptoms to component/control loop |
| K-K8S-003 | Kubelet and kube-proxy | Partial | Architecture lesson | Explain node responsibilities, dataplane implementation caveats | P1 | Learner diagnoses node vs service forwarding symptoms |
| K-K8S-004 | Pods and workload controllers | Partial | `workloads-and-controllers.md` (draft) | Runnable manifests for Pod, ReplicaSet, Deployment and rollout | P1 | Local Kind/Minikube tasks pass declared checks |
| K-K8S-005 | StatefulSets, DaemonSets, Jobs and CronJobs | Partial | Workloads lesson | Workload choice, identity/storage/completion semantics need exercise | P1 | Learner selects controller for scenarios and explains lifecycle |
| K-K8S-006 | Services, Ingress and Gateway API | Partial | Networking lesson; EKS gateway pages | General Kubernetes concepts need separation from AWS controller behavior and API maturity review | P1 | Local lab exposes app; dated official upstream references |
| K-K8S-007 | DNS and CoreDNS | Partial | `networking-and-dns.md` (draft) | Cluster DNS records, debugging and CoreDNS workload diagnostics | P1 | Learner resolves service name and diagnoses failure from pod |
| K-K8S-008 | CNI, networking and NetworkPolicy | Partial | Networking lesson and EKS VPC CNI content | Separate upstream model from EKS implementation; policy plugin caveats | P1 | Local network exercise states CNI and validates isolation |
| K-K8S-009 | ConfigMaps, Secrets and namespaces | Partial | `configuration-and-storage.md` (draft) | Safe config injection, namespace scope and secret caveats | P1 | Manifest task avoids embedding credentials and validates scope |
| K-K8S-010 | PV, PVC, StorageClass and CSI | Partial | Configuration/storage lesson | Storage lifecycle, dynamic provisioning, access mode and failure diagnosis | P1 | Local or simulated exercise explains pending claim and mount failure |
| K-K8S-011 | Requests, limits and resource quotas | Partial | `resources-and-scheduling.md` (draft) | Include quota/limit range and resource pressure practice | P1 | Learner diagnoses scheduling vs runtime OOM behavior |
| K-K8S-012 | Scheduling, affinity, taints and topology | Partial | Resources/scheduling lesson | Distinguish hard/soft constraints and topology spread; executable scenarios | P2 | Learner predicts placement from node/pod constraints |
| K-K8S-013 | PDB and safe disruption | Missing | No explicit competency/lesson identified | Explain voluntary disruption limits and relationship to availability | P2 | Rollout/maintenance scenario passes rubric |
| K-K8S-014 | RBAC, service accounts and security contexts | Partial | `security-and-rbac.md` (draft) | Least-privilege exercise and distinction from IAM/Pod Identity | P1 | Learner authorizes only required API actions and pod settings |
| K-K8S-015 | Admission controls and Pod Security | Partial | Security lesson / broader security content | PSS enforcement, admission flow and policy examples missing | P1 | Broken manifest rejected by documented local policy scenario |
| K-K8S-016 | HPA/VPA and cluster autoscaling/Karpenter | Partial | `scaling-and-troubleshooting.md`, EKS autoscaling | Separate pod, node and provisioning control loops; current support detail | P1 | Learner follows scale signals and identifies bottleneck |
| K-K8S-017 | Upgrades, troubleshooting, backup and disaster recovery | Partial | Troubleshooting and EKS upgrade pages | General Kubernetes upgrade/backup/restore learning sequence missing | P1 | Recovery exercise verifies control plane/data recovery assumptions |
| K-EKS-001 | EKS architecture, control/data plane and nodes | Partial | `content/docs/eks/` | Explain managed boundary and lifecycle with dated architecture references | P1 | Learner identifies AWS-managed vs customer-managed responsibilities |
| K-EKS-002 | Managed/self-managed nodes and Fargate profiles | Partial | EKS pages | Compare operational scope, limitations and cost | P1 | Architecture choice rubric reflects workload constraints |
| K-EKS-003 | EKS Auto Mode | Partial | `auto-mode-*` pages; [current official guide](https://docs.aws.amazon.com/eks/latest/userguide/automode.html) exists | Verify each claim’s support, capability boundaries, defaults and migration impacts against current docs | P1 | Dated official-doc review; reproducible version/Region context stated |
| K-EKS-004 | Access entries and IAM authentication | Partial | EKS security/access pages | Explain access entries vs legacy aws-auth and version/migration limits | P1 | Access troubleshooting exercise identifies principal mapping |
| K-EKS-005 | EKS Pod Identity and IRSA | Partial | EKS security pages | Explain trust, agent/add-on prerequisites, selection and migration | P1 | Learner grants least privilege and verifies workload identity |
| K-EKS-006 | VPC CNI, CoreDNS, kube-proxy, add-ons | Partial | EKS networking/add-on pages | Version compatibility, add-on ownership and upgrade lifecycle | P1 | Upgrade plan checks compatible components and rollback |
| K-EKS-007 | Load Balancer Controller and Gateway API | Partial | EKS load-balancing/Gateway pages | Controller ownership, API version/support and architecture tradeoffs need dated review | P2 | Current official references and tested manifests/claims |
| K-EKS-008 | EBS/EFS CSI and storage | Partial | Existing EKS storage references | IAM identity, topology, snapshots and failure modes need runnable exercises | P1 | Learner diagnoses provisioning/mount failure and cleanup |
| K-EKS-009 | EKS security, networking, observability and upgrades | Partial | Multiple EKS pages | Join fragmented topics into production operational sequence | P1 | Capstone covers upgrade, signals, access and network policy |
| K-EKS-010 | Multi-cluster and cost operations | Partial | Architecture/cost pages | Cluster fleet, shared services, failure domains and cost allocation | P2 | Architecture rubric compares cost and blast-radius decisions |
| K-ECO-001 | Lambda container images | Partial | `content/docs/lambda/` | Lifecycle, image constraints, cold start and ECR permissions need coherent path | P2 | Deploy/diagnose exercise and current limits cited |
| K-ECO-002 | AWS Batch | Partial | `content/docs/batch/` | Good service content exists; connect to container path and assessment | P2 | Learner chooses Batch vs ECS and runs safe first job |
| K-ECO-003 | Elastic Beanstalk Docker and Cluster Mode | Partial | `content/docs/elastic-beanstalk/` | Verify current platform modes and position vs ECS; connect to comparison guide | P2 | Current service status and deployment exercise reviewed |
| K-ECO-004 | AWS App Runner | Missing | No service section identified; [current official docs](https://docs.aws.amazon.com/apprunner/) exist | Write a focused comparison/guide or document a relevance-based defer decision; verify feature limits and pricing | P2 | Official AWS source review and audience/use-case decision precede content |
| K-ECO-005 | Lightsail Containers | Missing | No service section identified; [current official guide](https://docs.aws.amazon.com/lightsail/latest/userguide/amazon-lightsail-creating-container-services.html) exists | Verify current availability, limits and intended audience; document only proportionate coverage | P3 | Official status/relevance decision documented |
| K-ECO-006 | ROSA | Partial | `content/docs/rosa/` | Connect general OpenShift concepts and AWS responsibility boundary | P3 | Current AWS/Red Hat documentation review and use-case comparison |
| K-ECO-007 | Other AWS container services | Needs Review | ECR/ECS/EKS/Lambda/Batch/etc. present | Periodically inventory AWS service changes; avoid breadth for its own sake | P3 | Annual relevance review records include/defer decisions |

### Additional individually tracked Kubernetes requirements

| Requirement ID | Topic/capability | Current status | Evidence | Missing work / dependency | Priority | Verification criteria |
|---|---|---|---|---|---|---|
| K-K8S-018 | Kubernetes API server | Partial | Draft architecture lesson | Explain API request/auth/admission/persistence flow with versioned source | P1 | Learner traces an object request through API server stages |
| K-K8S-019 | etcd | Partial | Draft architecture lesson | Explain consistency, backup responsibility and operational sensitivity | P1 | Learner identifies what state a backup must preserve |
| K-K8S-020 | kube-scheduler | Partial | Draft architecture/resources lessons | Explain filtering/scoring and unschedulable evidence | P1 | Learner diagnoses Pending pod using event and resource data |
| K-K8S-021 | Controller Manager | Partial | Draft architecture lesson | Explain reconciliation/control loops and component boundaries | P2 | Learner explains why declared state is repeatedly reconciled |
| K-K8S-022 | Kubelet | Partial | Draft architecture lesson | Explain node agent duties and interaction with runtime | P1 | Learner separates node registration, pod startup and app health |
| K-K8S-023 | Kube-proxy | Partial | Draft architecture/network lessons | Explain Service dataplane role and implementation/version caveats | P2 | Learner diagnoses Service forwarding without assuming one proxy mode |
| K-K8S-024 | Pod object and lifecycle | Partial | `workloads-and-controllers.md` | Teach scheduling, init, readiness, restart and termination behavior | P1 | Learner interprets pod status and events in a local cluster |
| K-K8S-025 | ReplicaSet | Partial | Workloads lesson | Explain replica reconciliation and why Deployments commonly own ReplicaSets | P2 | Learner safely changes desired replica count and observes reconciliation |
| K-K8S-026 | Deployment | Partial | Workloads lesson | Rollout, revision, availability and rollback practice | P1 | Learner deploys a revision and safely rolls it back |
| K-K8S-027 | StatefulSet | Partial | Workloads lesson | Stable identity/ordering and storage association constraints | P2 | Learner chooses StatefulSet only when scenario requires its guarantees |
| K-K8S-028 | DaemonSet | Partial | Workloads lesson | Node selection, tolerations and rollout implications | P2 | Learner verifies one agent per eligible node in local cluster |
| K-K8S-029 | Job | Partial | Workloads lesson | Completion, retries, backoff and cleanup semantics | P2 | Learner diagnoses failed/completed job from status and logs |
| K-K8S-030 | CronJob | Partial | Workloads lesson | Schedule, concurrency policy, missed runs and history cleanup | P2 | Learner predicts concurrency behavior from manifest |
| K-K8S-031 | Ingress API | Partial | Kubernetes networking lesson | Explain API object vs controller and API-version support | P1 | Local controller-backed exercise states supported API version |
| K-K8S-032 | Gateway API | Partial | EKS Gateway pages, Kubernetes networking lesson | Explain upstream roles/resources separately from AWS integration and feature status | P2 | Learner maps Gateway, GatewayClass and Route responsibilities |
| K-K8S-033 | CoreDNS | Partial | `networking-and-dns.md` | Explain deployment, service discovery and DNS failure evidence | P1 | Learner resolves in-cluster service and diagnoses CoreDNS symptoms |
| K-K8S-034 | NetworkPolicy | Partial | Networking lesson | State that enforcement depends on CNI; test ingress/egress isolation locally | P1 | Lab verifies policy effect and names the enforcing plugin |
| K-K8S-035 | StorageClass and CSI driver | Partial | Configuration/storage lesson | Explain provisioner/driver interaction, parameters and topology | P1 | Learner traces PVC to storage provisioner and node mount |
| K-K8S-036 | ResourceQuota | Missing | No explicit dedicated topic | Teach namespace aggregate limits and admission failures | P2 | Learner diagnoses rejected pod due to quota and remedies safely |
| K-K8S-037 | PodDisruptionBudget | Missing | No explicit dedicated topic | Explain voluntary evictions, availability intent and limitations | P2 | Learner plans a drain with a PDB and explains blocked eviction |
| K-K8S-038 | Horizontal Pod Autoscaler | Partial | Scaling lesson | Teach metrics prerequisites, target semantics and scaling delay | P1 | Learner scales workload from metrics and identifies missing metrics API |
| K-K8S-039 | Vertical Pod Autoscaler | Missing | No explicit VPA topic identified | Explain recommendation/update modes, disruption and operational tradeoffs | P3 | Learner selects VPA/HPA roles for a workload scenario |
| K-K8S-040 | Cluster Autoscaler | Partial | Scaling lesson | Explain node group integration and scheduling-triggered scale behavior | P2 | Learner traces pending pod to node provisioning decision |
| K-K8S-041 | Karpenter | Partial | EKS/architecture material | Explain provider/discovery constraints, disruption and current AWS provider model | P2 | Learner diagnoses no-node provisioning from controller events |
| K-K8S-042 | Admission controllers | Partial | Security/RBAC lesson | Explain mutating/validating flow and failure impact | P2 | Learner traces a rejected request to admission policy |
| K-K8S-043 | Kubernetes upgrades | Partial | EKS upgrade material | Teach upstream skew policy, control-plane/node/add-on ordering and rollback limits | P1 | Upgrade plan checks supported skew and recovery boundaries |
| K-K8S-044 | Kubernetes backup and restore | Missing | No complete upstream recovery lesson identified | Define API state vs persistent data backup and restore verification | P2 | Restore exercise validates objects and application data separately |

## Knowledge layer — delivery, security, operations and architecture

| Requirement ID | Topic/capability | Current status | Evidence | Missing work / dependency | Priority | Verification criteria |
|---|---|---|---|---|---|---|
| K-DEV-001 | Git and GitHub | Partial | `foundations/git-and-github.md` (draft) | Branching, review, conflicts and safe collaboration practice | P1 | Learner completes local PR workflow exercise |
| K-DEV-002 | GitHub Actions | Missing | No coherent container pipeline curriculum identified | CI fundamentals, credentials/OIDC and build/deploy lab | P1 | Pipeline builds/scans/publishes artifact without long-lived key |
| K-DEV-003 | CodeBuild and CodePipeline | Missing | No coherent pipeline path identified | Compare AWS-native pipeline options and deployment integration | P2 | Working example with documented permissions and rollback |
| K-DEV-004 | Container build, scan, publish and deploy pipelines | Partial | Existing isolated service/lab automation | End-to-end repeatable pipeline with verification and promotion | P1 | Pipeline artifact digest is promoted and deployment outcome checked |
| K-DEV-005 | Helm and Kustomize | Missing | No dedicated learning track identified | Packaging/overlay use, versioning and tradeoffs | P2 | Local deployment exercise using pinned tool versions |
| K-DEV-006 | Argo CD, Flux and GitOps | Partial | ROSA material may touch GitOps | Canonical independent GitOps concepts and operational failure practice | P2 | Learner reconciles and troubleshoots a local application |
| K-DEV-007 | Terraform, CloudFormation and CDK | Partial | CloudFormation templates/labs exist | Structured IaC basics, provider/API versions, state and module design | P1 | Reproducible plan/deploy/cleanup exercise with no secret leakage |
| K-DEV-008 | Promotion, rollback and drift | Partial | Deployment and sandbox guardrail content | Environment promotion, artifact identity, rollback and drift exercise | P1 | Scenario verifies same immutable artifact and recoverable rollback |
| K-SEC-001 | Threat model and container isolation | Partial | Security lessons and production material | Threat-model workflow, trust boundaries and isolation limitations | P1 | Learner produces reviewed threat model for sample workload |
| K-SEC-002 | Image vulnerabilities, Trivy and Inspector | Partial | ECR scanning/security docs | Scanner comparison, finding lifecycle, false positives and remediation | P1 | Learner triages sample findings with documented thresholds |
| K-SEC-003 | SBOM and supply-chain security | Partial | ECR/OCI concepts, no full workflow | Generate, store, attest and consume SBOM with provenance | P1 | Artifact verification exercise records tool/version and result |
| K-SEC-004 | Image signing and verification | Partial | ECR/OCI content | End-to-end trust policy, key lifecycle and enforcement path | P1 | Learner rejects altered/untrusted artifact in safe lab |
| K-SEC-005 | IAM least privilege and secrets | Partial | ECS/EKS security docs | Cross-layer identity boundaries and secret rotation/revocation exercise | P1 | Policy and secret exposure review passes rubric |
| K-SEC-006 | Linux capabilities, seccomp, AppArmor, SELinux | Partial | Docker security lesson / ROSA SCC | Separate kernel controls and distro/runtime availability; practical profiles | P2 | Safe local policy scenario documents denied syscall/capability |
| K-SEC-007 | Kubernetes RBAC, Gatekeeper and Kyverno | Partial | Kubernetes security lesson | Admission policy implementation and policy testing missing | P1 | Rejected insecure manifest and accepted compliant manifest shown |
| K-SEC-008 | Falco/runtime security/CIS/compliance | Missing | No end-to-end operational path identified | Current tool/benchmark support, alert triage and response | P2 | Versioned rule/benchmark exercise and limitations documented |
| K-SEC-009 | Vulnerability response and incident response | Partial | Security/incident pages | Container-specific response, containment and evidence handling | P1 | Tabletop exercise with action criteria and rollback steps |
| K-OBS-001 | Metrics, logs and traces | Partial | CloudWatch/observability pages | Teach signal distinctions and correlation on one sample service | P1 | Learner follows request across signals to failure cause |
| K-OBS-002 | CloudWatch and Container Insights | Partial | `content/docs/observability/` | Current setup, cost, query and workload-level diagnosis | P1 | Learner answers operational question from sample data |
| K-OBS-003 | Prometheus and Grafana | Missing | No coherent curriculum identified | Metrics collection, dashboards, alerts and maintenance tradeoffs | P2 | Local stack dashboard and alert exercise |
| K-OBS-004 | OpenTelemetry and distributed tracing | Missing | No coherent curriculum identified | Instrumentation, context propagation, sampling and AWS integration | P2 | Trace demonstrates correlated service request and fault |
| K-OBS-005 | Alerting and SLIs/SLOs/SLAs/error budgets | Missing | No explicit SRE learning path identified | Define indicators/objectives and operational response practice | P1 | Learner defines measurable SLO and evaluates sample burn |
| K-OBS-006 | Incidents, postmortems and RCA | Partial | Incident library | Add blameless postmortem artifact, actions and evidence standards | P1 | Learner produces causal chain and preventive actions |
| K-OBS-007 | Capacity, load/performance and resilience | Partial | Autoscaling and cost content | Repeatable load test, capacity model and failure-domain exercises | P1 | Learner supports sizing and resilience recommendation with evidence |
| K-OBS-008 | DR, multi-AZ/Region and chaos engineering | Partial | Resilience/architecture pages | Recovery objectives, tested restore and controlled failure exercises | P2 | Runbook meets stated RTO/RPO in bounded lab or simulation |
| K-ARCH-001 | ECS vs EKS, Fargate vs EC2, Auto Mode vs node groups | Partial | `architecture/choosing-a-service.mdx` (local file modified; branch baseline may differ) | Decision rules need canonical criteria and test coverage for all intended options | P1 | Decision scenarios disclose assumptions and no universal winner |
| K-ARCH-002 | Lambda, Batch, Beanstalk, ROSA and App Runner comparisons | Partial | Service chooser | Confirm relevant services included and current lifecycle state | P2 | Each comparison cites official current docs and limitations |
| K-ARCH-003 | Workload, microservice, multi-account and multi-region architecture | Partial | Architecture and service pages | Add integrated reference architectures and failure-boundary reasoning | P2 | Architecture rubric checks security, resilience and operating model |
| K-ARCH-004 | Hybrid, migration, GPU/AI workloads and FinOps | Partial | ROSA, cost and service docs | Prioritize based on audience; verify current specialized AWS capabilities | P3 | Explicit relevance decision and evidence-based design exercise |

### Additional individually tracked developer and security requirements

| Requirement ID | Topic/capability | Current status | Evidence | Missing work / dependency | Priority | Verification criteria |
|---|---|---|---|---|---|---|
| K-DEV-009 | YAML | Partial | `foundations/configuration-formats.md` (draft) | Explain indentation, scalar/list/map forms, quoting and common parser errors | P1 | Learner diagnoses malformed config with a validator |
| K-DEV-010 | JSON | Partial | `foundations/configuration-formats.md` (draft) | Explain types, objects/arrays, escaping and strict syntax | P1 | Learner validates and interprets sample AWS/API JSON |
| K-DEV-011 | Basic programming concepts | Partial | `foundations/applications-and-rest-apis.md` (draft) | Define variables, functions, control flow, errors and process without assuming a language | P1 | Learner edits a small app configuration/health behavior |
| K-DEV-012 | REST APIs | Partial | `foundations/applications-and-rest-apis.md` (draft) | Explain resources, methods, status codes, idempotency and practical request | P1 | Learner inspects a sample request and diagnoses response |
| K-DEV-013 | Application configuration | Partial | Foundations and Docker lessons | Explain config precedence, env injection, defaults and secret boundaries | P1 | Learner deploys same app with environment-specific non-secret config |
| K-SEC-010 | Container network segmentation | Partial | ECS/EKS networking and security content | Tie network policy/security groups to threat boundaries and testing | P1 | Learner documents allowed flows and proves denied flow |
| K-SEC-011 | OPA Gatekeeper | Missing | No dedicated policy path identified | Introduce constraint templates/policies and policy test workflow if maintained relevance | P2 | Local policy rejects noncompliant manifest with understandable message |
| K-SEC-012 | Kyverno | Missing | No dedicated policy path identified | Explain policy resources, validation/mutation/generation and version scope | P2 | Local test evaluates compliant and noncompliant manifests |
| K-SEC-013 | Falco | Missing | No dedicated runtime security path identified | Review kernel/runtime requirements, rules and alert response limitations | P3 | Isolated safe event exercise is reproduced and limitations stated |
| K-SEC-014 | CIS benchmarks and compliance | Partial | Security pages reference hardening | Versioned benchmark mapping, scope and evidence collection workflow | P2 | Learner maps selected control to artifact and evidence source |
| K-SEC-015 | Container incident response | Partial | Existing incident library | Add containment, credential rotation, evidence preservation and recovery steps | P1 | Tabletop exercise scored against sequence and decision rubric |

## Learning layer

| Requirement ID | Capability | Current status | Evidence | Missing work / dependency | Priority | Verification criteria |
|---|---|---|---|---|---|---|
| L-ONB-001 | Clear zero-experience starting point | Partial | Foundations overview | Add orientation, “what you need”, safe setup and first activity | P1 | New learner identifies start and completes first task unaided |
| L-ONB-002 | Skills/experience placement assessment | Missing | No onboarding questionnaire | Build optional self-assessment that recommends a path without blocking access | P2 | Answers map to documented path suggestions and can be reset |
| L-ONB-003 | Pace, duration and objectives | Partial | Some page metadata | Define effort estimates and learning outcomes consistently | P2 | Published path estimates explain assumptions and objectives |
| L-PATH-001 | Complete AWS Container Beginner path | Partial | Foundations/Docker/K8s overviews; role/service paths | Explicit ordered course with competencies, practice and completion criteria | P1 | Path is graph-valid and all milestones have assessment + lab |
| L-PATH-002 | Docker and Container Fundamentals path | Partial | Docker overview/competencies | Curated path and local labs needed | P1 | Learner builds, debugs and optimizes independently by rubric |
| L-PATH-003 | AWS ECS Engineer path | Partial | ECS service roadmap/role path | Explicit prerequisites, ordered ECS tasks and production assessment | P1 | Deploy and troubleshoot exercise meets rubric |
| L-PATH-004 | AWS EKS/Kubernetes Engineer path | Partial | EKS roadmap, standalone K8s overview | Ensure independent Kubernetes prerequisites precede EKS | P1 | Local K8s assessment is prerequisite to EKS path milestone |
| L-PATH-005 | Container Security Engineer path | Partial | Security role path | Curated sequence, lab evidence and capstone | P1 | Threat model, secure image and runtime/policy work evaluated |
| L-PATH-006 | Container DevOps Engineer path | Partial | DevOps role path | Add CI/CD, IaC, promotion and rollback assessments | P1 | End-to-end delivery project meets criteria |
| L-PATH-007 | Container SRE Engineer path | Partial | SRE role path | Add observability, SLO, incident and reliability practice | P1 | Learner diagnoses service-level scenario and proposes measured remediation |
| L-PATH-008 | AWS Container Architect path | Partial | Architect role path | Make tradeoffs and architecture rubric explicit | P2 | Capstone reviewed against availability/security/cost/operations rubric |
| L-PATH-009 | AWS Container FinOps path | Partial | FinOps role path and estimator | Ordered tasks and evidence-backed cost optimization | P2 | Learner compares estimate to assumptions and justifies changes |
| L-PATH-010 | AWS Container Application Developer path | Partial | Developer role path | Tie application config/health/telemetry/image/deploy competencies together | P2 | App container project passes operational readiness checks |
| L-PREREQ-001 | Explain why each prerequisite exists | Partial | Competency prerequisite graph | Add learner-facing rationale; graph edges currently do not encode explanation | P1 | Each path edge has visible reason and remediation link |
| L-ASSESS-001 | Knowledge quizzes and answer explanations | Missing | Criteria metadata only | Implement content-backed assessment items with feedback | P1 | Questions test application, provide rationale for each option |
| L-ASSESS-002 | Scenario, CLI, YAML and architecture assessments | Missing | No common evaluator | Create safe assessment format and verifiable/manual rubric | P1 | Scenario has evidence, expected reasoning and score criteria |
| L-ASSESS-003 | Practical assessment and submission evidence | Missing | No submission model | Define evidence-based criteria without falsely auto-awarding pass | P1 | Learner can submit/check artifacts against explicit rubric |
| L-ASSESS-004 | Milestone and capstone assessment | Missing | Documentation criteria only | Add progressively difficult capstones and reviewer/automated rubric | P1 | Capstone acceptance criteria test functionality, security and cleanup |
| L-PROG-001 | Lesson/competency/path progress | Partial | `progress.ts` localStorage | Link state to paths, distinguish viewed from practiced and completed | P1 | State updates across route, survives reload and can be recovered |
| L-PROG-002 | Assessment results and learning history | Missing | No result model | Add local-first result/evidence export; account remains optional | P2 | Data export/reset documented and privacy checked |
| L-PROG-003 | Cross-device progress | Missing | Browser-local storage only | Optional future sync decision; do not add backend without evidence of demand | P3 | ADR and privacy/cost analysis before implementation |
| L-SUPPORT-001 | Glossary, references, common errors and next steps | Partial | Glossary/reference and cross-links are uneven | Standardize reusable support components and related links | P2 | Lesson metadata has navigable glossary/prerequisite/next lesson |

## Engineering layer

| Requirement ID | Capability | Current status | Evidence | Missing work / dependency | Priority | Verification criteria |
|---|---|---|---|---|---|---|
| E-LAB-001 | Local Docker fundamentals lab | Missing | Published labs are AWS-targeted | Build local image/run/inspect/debug lab, no paid service needed | P1 | Clean-machine run completes with expected results and cleanup |
| E-LAB-002 | Docker image optimization lab | Partial | `evidence/dockerfile-optimisation/` exists; no published beginner flow established | Make reproducible lab with benchmark assumptions and security tradeoffs | P1 | Script validates output on documented runtime versions |
| E-LAB-003 | Docker network/storage/Compose lab | Missing | Docker lessons only | Add multi-container app and injected failure challenge | P1 | Learner resolves DNS/port/volume failure locally |
| E-LAB-004 | Local Kubernetes Kind/Minikube lab | Missing | K8s overview references local environments | Publish install/version, manifest, validation and full teardown | P1 | Reproducible on supported host; no cloud credentials required |
| E-LAB-005 | Kubernetes workloads/network/storage/security labs | Missing | No local published Kubernetes lab sequence | Build progressive workloads and failure labs after local base | P1 | Acceptance checks cover rollout, DNS, storage and RBAC |
| E-LAB-006 | ECR, ECS and Fargate labs | Partial | Existing AWS ECR/ECS labs | Improve path links, permissions/cost/cleanup, failure validation | P1 | Each lab is independently reproduced and cleanup verified |
| E-LAB-007 | EKS practical labs | Partial | Several EKS AWS lab pages | Add explicit prerequisites, cost bounds, teardown and learner evidence | P1 | Clean account path and documented residual-charge review |
| E-LAB-008 | CI/CD, IaC, Helm and GitOps labs | Missing | No coherent progression | Build local-first then optional AWS deployment exercises | P2 | Pipeline/deployment can be verified and rolled back |
| E-LAB-009 | Security, observability and cost labs | Partial | Individual security/cost content exists | Create practical scan/policy/metrics/optimization activities | P1 | Findings and cost deltas validated with stated assumptions |
| E-LAB-010 | Lab quality and safety metadata | Partial | Content schema and lab cards | Re-audit each lab; two published labs have status `draft` | P0 | All published labs have reviewed status, cost, permissions, cleanup and evidence |
| E-PROJ-001 | Beginner project: containerize and deploy app | Partial | First AWS container lab/practices | Define project brief, acceptance criteria and local choice | P1 | Learner builds and explains a functioning app deployment |
| E-PROJ-002 | Intermediate ECS/EKS/CI-CD projects | Partial | Some AWS labs | Convert isolated labs into integrated assessed projects | P1 | Project includes deployment, observability, security and cleanup |
| E-PROJ-003 | Advanced production capstones | Missing | No complete capstone portfolio found | Add architecture, automation, resilience, security and cost rubric | P2 | Capstone has reproducible evidence, failure test and evaluator rubric |
| E-INC-001 | ECS incident investigation | Partial | Existing ECS incidents | Validate event/log realism, diagnosis sequence and prevention | P1 | Incident can be solved before reveal using sufficient evidence |
| E-INC-002 | EKS incident investigation | Partial | Existing EKS cases including consolidation timeout | Expand CNI/DNS/storage/autoscaler/upgrades and prevention checks | P1 | Reproducible evidence and root cause are technically verified |
| E-INC-003 | Docker/network/IAM/storage/security incidents | Partial | Container failure guide and selected incidents | Add isolated, replayable scenarios for key foundation-to-service faults | P1 | Learner evidence shows hypothesis revision and verified resolution |
| E-INC-004 | Incident interactive reveal/investigation | Partial | `IncidentInvestigation.astro` | Ensure solution cannot trivially short-circuit activity; accessibility and state tested | P2 | Keyboard and screen-reader flow works; source page doesn't claim grading |
| E-FAIL-001 | Safe local failure simulation | Missing | Incident prose and optional hosted sandbox | Provide Docker Compose/Kind broken manifests before cloud failure injection | P1 | Resettable scenario with no external resources |
| E-FAIL-002 | AWS failure simulation safety | Partial | Sandbox and lab guardrails | Define explicit opt-in, budget ceiling, expiry and cleanup monitoring | P1 | Failure lab cannot run without consent and verified cleanup boundary |

## Product, technical quality and open-source governance

| Requirement ID | Capability | Current status | Evidence | Missing work / dependency | Priority | Verification criteria |
|---|---|---|---|---|---|---|
| P-UX-001 | Search and navigation | Partial | Starlight search/sidebar, paths/labs pages | Add/filter service, level, content status and artifact relationships across catalog | P2 | Keyboard-accessible filters and direct-link search results validated |
| P-UX-002 | Mobile, keyboard and contrast accessibility | Partial | `apps/website/src/styles/atlas.css` and semantic components | No comprehensive automated/manual browser audit evidence | P1 | WCAG-targeted audit with keyboard, contrast and narrow viewport checks |
| P-UX-003 | Diagrams, code and print usability | Partial | Markdown/code patterns | Standardize accessible diagrams, copyable commands and print styling | P2 | Representative pages tested for readability/print/keyboard |
| Q-TEST-001 | Content and internal-link validation | Complete | `scripts/check-content.mjs`, `check-links.mjs` | Keep checks maintained; validate current run output | P1 | CI checks fail on malformed content/broken internal links |
| Q-TEST-002 | Competency and cross-layer integrity | Partial | `apps/website/test/integrity.test.ts` | Extend to all metadata and path/lab/project/incident relationships | P1 | Duplicate IDs, cycles, dangling/orphan refs fail CI |
| Q-TEST-003 | External links and source validity | Partial | Weekly Lychee and AWS docs checks | Link existence is not technical authority/content freshness | P2 | Dated source links and stale/deprecated feature review tracked |
| Q-TEST-004 | Browser accessibility/responsive testing | Missing | No automated browser axe/viewport suite identified | Add CI checks and manual review checklist | P1 | Automated scan plus representative desktop/mobile keyboard journey |
| Q-TEST-005 | Dependency security and performance/SEO | Partial | Build/CI workflows | Add explicit audit cadence, thresholds and production metrics | P2 | CI/report documents supported checks and response ownership |
| Q-CONT-001 | Editorial review, status and freshness | Partial | `content-status.md`, metadata and freshness workflow | Clarify publish gate, reviewers, version/Region/CLI requirements and stale remediation | P0 | No public new draft mistaken for reviewed reference; stale content routed |
| Q-CONT-002 | AWS/Kubernetes version and deprecation tracking | Partial | External docs checking | Add version-sensitive feature inventory and official-source signoff | P1 | Claims have last-reviewed date and target versions/Region where relevant |
| Q-OSS-001 | Contribution, issue and PR workflow | Partial | `CONTRIBUTING.md`, templates, contributor registry | Add curriculum/lab review checklists and external technical reviewer flow | P2 | Contributor can submit an accurate new lesson/lab using templates |
| Q-OSS-002 | Code of Conduct, roadmap, releases and ownership | Partial | Root roadmap/audit docs and ADRs | Add code of conduct, public roadmap/release/version/ownership policy | P2 | Maintainer responsibilities and release process discoverable |

## Interpretation and prioritization

- **P0** items block safe, trustworthy use or auditability: merge conflict resolution and public draft/lab editorial gates.
- **P1** items are central to the learner promise: foundations, local Docker/Kubernetes practice, explicit paths, assessment, ECS/EKS competence and cross-layer graph integrity.
- **P2** expands depth, governance and product quality after the core course can be completed.
- **P3** is specialist breadth or future investment, subject to current AWS service relevance and audience demand.

Status decisions should be revisited at each milestone with evidence; the matrix is not a claim that all rows must become standalone articles. A coherent lesson, project or integrated reference can satisfy several requirements only if each row’s verification criteria are met.
