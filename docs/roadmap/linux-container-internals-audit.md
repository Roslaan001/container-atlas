# Linux and Container Internals Competency Audit

**Audit date:** 2026-12-16  
**Base:** `main` at `99417f7`  
**Scope:** Existing competency and content coverage for Linux/container internals and adjacent Kubernetes runtime concepts.

## Summary

The repository contains 147 competencies and 197 documentation pages with Atlas metadata. The requested curriculum areas are substantially represented already, so this audit does not propose new competency IDs. It found two focused depth gaps in existing lessons: the containerd shim/`runc` layer was not explained, and learners were shown cgroup v1 and v2 observations without a clear explanation that their hierarchy and controller interfaces differ.

This change addresses both gaps in the existing lessons. The surrounding competency graph remains intact.

## Existing coverage

| Area | Existing coverage | Assessment |
|---|---|---|
| Linux processes and namespaces | `foundations.linux.processes`; `foundations.namespaces.inspect`; local container lesson inspects PID, network, mount and UTS namespaces from inside and outside a container | Covered with observable local commands. Namespace comparison is tied to the existing competency. |
| cgroup resource enforcement | `foundations.resources.memory-limits`; `foundations.resources.cpu-throttling`; local lesson reads v2 `memory.max` and `cpu.max`; CPU lesson reports v1 Fargate and v2 EKS/local observations | Practical coverage exists. The v1/v2 interface distinction was implicit, not taught clearly. |
| Container security controls | `foundations.container.isolation-controls`; lesson and practice compare capability sets and `no-new-privileges`, and distinguish seccomp from AppArmor/SELinux | Strong local practice. The content correctly states what it does not verify. |
| Images and filesystem layers | `foundations.images.layers`; lesson explains OCI changesets, OverlayFS copy-up and whiteouts, and writable layers | Covered with concrete evidence and implementation caveats. |
| OCI, CRI and container runtimes | `docker.oci.runtimes`; lesson explains OCI specifications, Docker Engine, containerd, CRI-O, kubelet and CRI | Main roles covered. The containerd shim and `runc` implementation layer were missing. |
| Kubernetes internals and networking | Existing architecture, control-loop and data-plane lessons plus Kubernetes practice links cover control plane, scheduling, CNI, Services, DNS, policy and eBPF-related implementation distinctions | Covered across several lessons and practice pages; no duplicate competency justified by this audit. |

Coverage describes what repository content teaches and links. It is not a claim that every page is production-verified: Atlas content retains its own draft, local-test and AWS-verification metadata, and this change does not upgrade those trust states.

## Data model and integration

The competency graph remains canonical in `content/competencies/*.yaml`; lesson and practice relationships are declared in Atlas frontmatter. Existing competency IDs already provide suitable homes for this material:

- `foundations.namespaces.inspect`
- `foundations.resources.memory-limits`
- `foundations.resources.cpu-throttling`
- `foundations.container.isolation-controls`
- `foundations.images.layers`
- `docker.oci.runtimes`
- `kubernetes.architecture.local`
- `kubernetes.networking`

No schema or migration is needed. No new competency or duplicate lesson is warranted for the two gaps found.

## Changes made

1. Extended `content/docs/docker/oci-and-runtimes.md` to explain the common kubelet → CRI → containerd → shim → `runc` path, label `runc` as an OCI runtime implementation, and state that distributions and managed services can differ.
2. Extended `content/docs/foundations/what-is-a-container.md` to contrast the cgroup v2 unified hierarchy and familiar files with common v1 controller files, warn about hybrid configurations, and link to the existing measured cross-version CPU investigation.

## Security, risks and limitations

- The runtime call path is explicitly presented as a common implementation model, not a promise about every Kubernetes distribution or managed node.
- Cgroup file names and paths depend on version and host configuration. The lesson tells learners to identify the active controller and use matching documentation; it does not claim the local Finch/macOS or Windows VM exposes the host's cgroup configuration.
- The audit does not claim new AWS validation. The cited v1/v2 observations are already documented in the repository's existing CPU lesson.
- This is a content-only change: no application code, dependencies, schemas, authentication, or deployment architecture changed.

## Recommended sequence

1. Review and merge the two content-depth updates.
2. In a later curriculum task, audit the next genuinely thin area against existing competency IDs before writing new competencies. Candidate areas include low-level Linux networking (`iptables`/`nftables`, bridges and namespaces) and container runtime inspection, if practical exercises can be made reproducible on supported local environments.
3. Add new competency IDs only when an observable outcome cannot fit an existing node without conflating distinct skills; connect each new node to lesson, practice or assessment content at the same time.
