# Container Atlas content matrix

This matrix is a curriculum map, not a claim that every listed concept is fully taught. “Current coverage” points to repository areas; “next content” identifies the sequence needed to meet the product brief. The current 113 competency records are a useful skeleton but cover a fraction of the detailed subject list below.

| Domain / subjects | Current repository coverage | Prerequisites | Next lessons and outcomes |
|---|---|---|---|
| Cloud foundations: cloud models, Regions/AZs, shared responsibility | First AWS lab and AWS-specific content | None | Cloud computing concepts → AWS global infrastructure → accounts, Regions, shared responsibility, budgets. |
| Linux and shell: filesystem, CLI, processes, permissions, packages, scripting | Thin; no dedicated foundations/Linux section | Computer basics | Navigate files; inspect processes; manage users/permissions; use pipes and shell scripts; diagnose a service. |
| Networking: IP/subnetting, DNS, TCP/UDP, HTTP(S), TLS/certs | `foundations/networking-basics.md`, `networking/`, service networking | Linux CLI | Build an address/subnet model; use `dig`, `curl`, `ss`; tell DNS/refusal/timeout/TLS errors apart. |
| Git, YAML/JSON, application architecture | Examples across content | CLI | Commit and branch; read structured config; understand process/port/dependency boundaries. |
| Containers and Docker | `foundations/what-is-a-container.md`, images, Dockerfile optimization, health, resource and lifecycle content | Linux processes, networking | CLI lifecycle; image build/cache/context; multi-stage; volumes; networking; Compose; OCI/containerd/CRI. |
| AWS identity and core infrastructure | `security/`, `networking/`, `cost/`, ECS/EKS service pages | AWS foundations, networking | IAM users/roles/policies and STS; VPC/subnets/routes/SG/NACL; EC2/EBS/EFS/S3; load balancing; CloudWatch/CloudTrail/SSM/secrets/KMS/budgets. |
| ECR | `ecr/`, practices, ECR incidents/labs | Docker build, AWS identity/networking | Auth/policies; lifecycle/cost; scan/Inspector; replication/cross-account; pull-through; multi-arch; OCI artifacts; signing/verification. |
| ECS | `ecs/`, Fargate, incidents, labs | Containers, ECR, IAM, VPC | Clusters/tasks/services/roles; EC2/Fargate/capacity; placement/autoscaling; deployments; ALB/service discovery/Service Connect; EFS/Exec/logging/FireLens/Insights; security/operations/cost. |
| Kubernetes core | Kubernetes topics appear in `eks/`; no standalone domain | Linux, networking, Docker | Control plane/nodes/runtime; API/kubectl/YAML; workloads; services/Ingress/Gateway/DNS/CNI/policies; config/secrets; storage/CSI; resources/scheduling; RBAC/security; HPA/VPA/Cluster Autoscaler/Karpenter; upgrades/backup/debugging. |
| EKS | `eks/`, EKS incidents/labs | Kubernetes core, AWS IAM/VPC/ECR | Cluster provisioning; node groups/Fargate/Auto Mode; access entries/Pod Identity/IRSA; add-ons/CNI/CoreDNS; LB/Gateway; EBS/EFS CSI; upgrades/multicluster/security/observability/cost. |
| Wider AWS ecosystem | `lambda/`, `batch/`, `elastic-beanstalk/`, `rosa/` | Docker, AWS foundations | Add App Runner and Lightsail Containers; cover deployment, network, security, limitations, cost, troubleshooting and trade-offs for every service. |
| CI/CD and IaC | Pipeline/GitOps examples in `rosa/` and service content | Git, Docker, ECR, ECS/EKS | GitHub Actions, CodeBuild/CodePipeline; Terraform/provider/modules, CloudFormation, CDK/drift; Helm/Kustomize; Argo CD/Flux; rollback and deployment strategies. |
| Security/DevSecOps | `security/`, ECR scanning, security practices | Linux, IAM, images, Kubernetes | Threat model; Trivy/Inspector; SBOM/sign/verify; secrets; isolation/capabilities/seccomp/AppArmor/SELinux; RBAC/PSA/admission/OPA/Kyverno/Falco; CIS/compliance/IR. |
| Observability/SRE | `observability/`, practices and incidents | AWS services, workloads | Logs/metrics/traces; CloudWatch Insights; Prometheus/Grafana/OpenTelemetry; alerting; SLIs/SLOs/SLAs/error budgets; incidents/postmortems; capacity/load/HA/DR/chaos/multi-region. |
| Architecture and FinOps | `architecture/`, `cost/`, pricing estimator | AWS services, workload requirements | Full pairwise service trade-offs; cost assumptions; Fargate/EC2/Auto Mode; cost allocation, idle resources, budgets, sensitivity ranges and actual bill caveats. |

## Competency prerequisites

The intended primary graphs are:

```text
Cloud + Linux CLI → processes/permissions → networking → Git/config → Docker
Docker → image build/registry → ECR → IAM/VPC → ECS → ECS operations and production
Docker → Kubernetes core → workloads/network/storage/security → EKS → EKS operations and production
```

Security, cost and observability outcomes cross-cut both ECS and EKS. Path definitions should point to competency IDs rather than create a second prerequisite graph.

## Topic-level coverage map

“Planned lesson” names below describe content slices to author and review; they are not published-page claims. Existing routes are linked where coverage is present. For AWS/Kubernetes feature details, lesson authors should validate the target service/version against official documentation immediately before changing a draft to reviewed or tested.

| Service / subject set | Canonical or planned lesson(s) | Prerequisites | Current state |
|---|---|---|---|
| Cloud: IaaS/PaaS/SaaS; Regions/AZs; responsibility model | Planned: Cloud concepts and AWS global infrastructure | None | Missing as a coherent beginner section |
| Linux: shell/CLI; filesystem; processes; permissions; scripting | [Linux CLI](/foundations/linux-cli/), [processes](/foundations/linux-processes/), [permissions](/foundations/linux-permissions/); planned: shell scripts and administration | None → CLI → processes/permissions | Three new Draft lessons; scripting and admin missing |
| Networking: addressing/subnetting; DNS; TCP/UDP; HTTP/HTTPS; TLS/certificates | [Networking basics](/foundations/networking-basics/); planned: IP/subnets and DNS/TLS diagnostics | Linux CLI | Partial |
| Git, YAML/JSON, application architecture | Planned: Git workflow; read YAML/JSON; application process/port/dependency model | Linux CLI | Missing as standalone learning units |
| Docker and OCI: Engine/CLI; Dockerfile/context/cache/layers; multi-stage; tags; networks; volumes; Compose; health; limits; image optimization | [What a container is](/foundations/what-is-a-container/), [images/layers/platforms](/foundations/images-layers-platforms/), [Dockerfile optimization](/foundations/dockerfile-optimisation/), [health checks](/foundations/health-checks/), [resource limits](/foundations/cpu-limits/); planned: Docker CLI, Compose, networks/storage | Linux, app architecture | Partial |
| Container runtimes: containerd; CRI-O; OCI specifications | Planned: OCI images and runtime interfaces | Docker image/process basics | Missing as a deliberate comparison |
| AWS identity: IAM; STS; least privilege; task and workload roles | Existing `security/` and ECS/EKS identity content; planned: AWS identity and temporary credentials | Cloud/AWS account basics | Partial |
| AWS network: VPC; subnets; IGW; NAT; route tables; SG; NACL; load balancers; ALB/NLB | Existing `networking/`, ECS/EKS/Fargate pages; planned: trace a packet through a VPC | Networking basics, IAM | Partial |
| AWS compute/storage/operations: EC2; EBS; EFS; S3; CloudWatch; CloudTrail; Systems Manager; Secrets Manager; Parameter Store; KMS; Budgets; Pricing Calculator | Existing service and cost sections; planned: AWS building blocks for containers | Cloud, IAM, networking | Partial; not yet a sequenced foundation |
| ECR: private/public; auth; publish/pull; lifecycle; repository policies; scans/Inspector; replication; cross-account; cache; multi-arch; OCI artifacts; signing/verification; cost | Existing `ecr/`, ECR labs/incidents; planned: image supply chain and advanced registry security | Docker images, IAM, AWS networking | Good core coverage; verify remaining advanced features |
| ECS: architecture; cluster/task/task definition/service; container definition; task/execution roles; EC2/Fargate; capacity provider/Cluster Auto Scaling/service autoscaling; placement | Existing `ecs/`, `fargate/`, ECS labs; planned: ECS launch/capacity choices | Docker, ECR, IAM, VPC | Strong service coverage; fill gaps and join into path |
| ECS operations: rollout/blue-green/CodeDeploy; load balancing; discovery/Cloud Map/Service Connect; networking; EFS; Exec; secrets; log drivers/FireLens; Container Insights; Managed Instances; Anywhere; health/security/troubleshooting/production/cost | Existing ECS pages/practices/incidents; planned: ECS operational reference and incident set | ECS fundamentals, IAM, VPC, observability | Partial; some topics absent or implicit |
| Kubernetes architecture and API: API server; scheduler; controller manager; etcd; kubelet; kube-proxy; runtime; kubectl; YAML/API objects | Planned: Kubernetes architecture and first cluster | Linux, networking, container runtime | Missing as independent curriculum |
| Kubernetes workloads: Pods; ReplicaSets; Deployments; StatefulSets; DaemonSets; Jobs/CronJobs; init/sidecars | Planned: Workload controllers and pod lifecycle | Kubernetes architecture, YAML | Missing as an ordered domain |
| Kubernetes networking: Services; Ingress; Gateway API; CoreDNS; CNI; NetworkPolicy | Planned: Kubernetes network path and policy | Kubernetes workloads, networking basics | Partial in EKS context; standalone treatment missing |
| Kubernetes config/storage/resources: ConfigMaps/Secrets; PV/PVC/StorageClass/CSI; requests/limits; quotas | Existing EKS storage/autoscaling/practices; planned: Kubernetes storage and resource model | Workloads, Linux permissions, networking | Partial; independent concepts needed |
| Kubernetes scheduling/security/operations: selectors/affinity/anti-affinity; taints/tolerations; topology spread; PDB; RBAC/service accounts; Pod Security Standards; admission; HPA/VPA/Cluster Autoscaler/Karpenter; troubleshooting/upgrades/backup/DR | Existing EKS/incident content; planned: Kubernetes scheduling, security and operations | Kubernetes workloads, IAM concepts | Partial and EKS-coupled |
| EKS: provisioning; managed/self-managed nodes; Fargate profiles; Auto Mode; access entries/IAM; Pod Identity/IRSA; VPC CNI/CoreDNS/kube-proxy/add-ons | Existing `eks/`, labs and incidents; planned: EKS cluster and identity choices | Kubernetes core, IAM, VPC, ECR | Strong growing coverage; complete prerequisites and versions |
| EKS operations: load balancer/Gateway; EBS/EFS CSI; networking; observability/security; upgrades; multicluster; cost/production | Existing `eks/` and cross-cutting sections; planned: production EKS operations | EKS fundamentals and Kubernetes operations | Partial |
| Lambda container images | Existing `lambda/` and lab; ensure architecture, use case, deployment, networking, security, limits, cost and troubleshooting stay cross-linked | Docker, IAM, ECR, AWS networking | Existing section; audit completeness as path |
| AWS Batch | Existing `batch/`, incidents and lab; ensure queue/compute environment, array/MNP, Spot, retry, security, cost and troubleshooting | Docker, IAM, ECR, EC2/Fargate basics | Existing section; audit completeness as path |
| Elastic Beanstalk Docker/Cluster Mode | Existing `elastic-beanstalk/`, labs and incidents; ensure deployment model, networking, security, costs, limitations and migration choices | Docker and AWS foundations | Existing section; audit current service lifecycle |
| ROSA; App Runner; Lightsail Containers | Existing `rosa/`; planned App Runner and Lightsail guides; compare managed platform trade-offs | AWS foundations, Docker; Kubernetes for ROSA | ROSA exists; App Runner and Lightsail missing |
| CI/CD, IaC and deployment: GitHub Actions; CodeBuild/CodePipeline; Terraform/provider/modules; CloudFormation; CDK; drift; Helm; Kustomize; Argo CD; Flux/GitOps; rollback strategies | Existing examples in service areas; planned: container delivery pipeline and IaC paths | Git, Docker, ECR, IAM; ECS/EKS | Partial, no cohesive learning path |
| Security/DevSecOps: threat models; Trivy/Inspector; SBOM; signing; secrets; isolation/capabilities/seccomp/AppArmor/SELinux; RBAC; OPA/Kyverno; Falco; CIS/compliance/IR | Existing `security/`, ECR scanning and practices; planned: supply chain, runtime policy and response | Linux permissions, IAM, Docker, Kubernetes | Partial; several named controls missing |
| Observability/SRE: metrics/logs/traces; CloudWatch Insights/Container Insights; Prometheus/Grafana/OpenTelemetry; alerts; SLI/SLO/SLA/error budgets; incidents/postmortems; capacity/load/HA/DR/chaos/multi-AZ/region | Existing `observability/`, incidents and practices; planned: instrumented workload and SLO/incident curriculum | AWS workload deployment, networking | Partial; tool and SRE breadth missing |
| Architecture and FinOps: ECS/EKS; Fargate/EC2; EKS Auto Mode/node groups; Lambda/ECS; Batch/ECS; Beanstalk/ECS; ROSA/EKS; App Runner/ECS | Existing chooser, `architecture/` and estimator; planned: pairwise decision guides and assumption-sensitive cost examples | AWS services, workload and team requirements | Existing core decision support; comparisons incomplete |

## Lesson baseline

For each lesson, include the applicable parts of: level, prerequisites, objectives, explanation, diagram, practical example, command/config and expected output, mistakes, troubleshooting, security/cost notes, official references, related content, exercises, status, review date and tested environment/version. Conceptual pages should not fabricate command output. Build-time checks should require metadata and links; human review remains necessary for technical quality.

## Beginner knowledge slice (Milestone 2)

The following routes are now authored as canonical Knowledge Layer lessons. Their `draft` status is intentional: references are linked, but independent technical review and command execution have not been claimed. Competency IDs are the single prerequisite graph; frontmatter links each lesson to its competency.

| Sequence | Canonical lessons | Competency links | Next layer |
|---|---|---|---|
| Linux operations | [CLI](/foundations/linux-cli/), [permissions](/foundations/linux-permissions/), [processes](/foundations/linux-processes/), [administration](/foundations/linux-administration/), [shell scripting](/foundations/shell-scripting/) | `foundations.linux.*` | Local host investigation exercises; then container process model. |
| Networking | [network model](/foundations/networking-model/), [IP/subnets](/foundations/ip-addresses-and-subnets/), [DNS/HTTP/TLS](/foundations/dns-http-tls/) | `foundations.networking.*` | Docker connectivity learning and existing AWS networking. |
| Cloud/AWS basics | [cloud models](/foundations/cloud-computing/), [accounts/CLI](/foundations/aws-accounts-and-cli/), [IAM](/foundations/aws-iam-basics/), [VPC](/foundations/aws-vpc-basics/), [core services](/foundations/aws-core-services/) | `foundations.cloud.*`, `foundations.aws.*` | ECR/ECS/EKS concepts; no AWS resource required by these lessons. |
| Developer tools and applications | [Git/GitHub](/foundations/git-and-github/), [YAML/JSON/config](/foundations/configuration-formats/), [application/API model](/foundations/applications-and-rest-apis/) | `foundations.developer.*`, `foundations.application.*` | Docker build and run. |
| Docker | [architecture/CLI](/docker/architecture-and-cli/), [build/images](/docker/build-and-image-design/), [run/diagnose](/docker/run-and-diagnose/), [networking](/docker/networking-and-service-discovery/), [storage/Compose](/docker/storage-and-compose/), [security/optimisation](/docker/security-and-optimisation/), [OCI/runtimes](/docker/oci-and-runtimes/) | `docker.*` | ECR for image distribution or Kubernetes for orchestration. |
| Independent Kubernetes | [architecture/local cluster](/kubernetes/architecture-and-local-clusters/), [workloads](/kubernetes/workloads-and-controllers/), [network/DNS](/kubernetes/networking-and-dns/), [config/storage](/kubernetes/configuration-and-storage/), [resources/scheduling](/kubernetes/resources-and-scheduling/), [security/RBAC](/kubernetes/security-and-rbac/), [scale/troubleshoot](/kubernetes/scaling-and-troubleshooting/) | `kubernetes.*` | EKS only after the core Kubernetes sequence. |

### Honest coverage and remaining depth

These lessons establish a connected beginner route, not exhaustive coverage of every enumerated subject. Follow-on work remains for detailed Linux service/package variants and disk diagnostics, IPv6 subnet practice and routing/NAT/load-balancing drills, the AWS console guided walkthrough and billing guardrails, Docker Compose project/lab validation and runtime comparison labs, and Kubernetes NetworkPolicy/CNI/CSI/admission/upgrade/backup deep dives. Page exercises specify evidence to collect; they do not record learner completion or claim that commands were run by maintainers.
