# Linux Networking Curriculum Audit

**Audit date:** 2026-12-16
**Base:** `main` at `35e0e31`
**Scope:** Existing competency and content coverage for Linux and container networking, with emphasis on namespaces, bridges/veth, routes, packet filtering, CNI and eBPF.

## Summary

The repository already has substantial conceptual coverage. The 147-competency graph includes the general networking model, Docker network connectivity and Kubernetes data-plane troubleshooting. Lessons explain network namespaces, common veth and bridge patterns, routes, CNI boundaries, Services, policy enforcement, iptables/nftables and eBPF, with explicit caveats that implementation details vary.

The gap is practical progression. Docker networking currently has an untested illustrative command, while Kubernetes packet-path investigation is primarily conceptual or tied to EKS cluster practice. There is no focused, reproducible, no-cloud practice that asks a learner to inspect container network namespaces and routes and distinguish a name/port symptom. This change adds that practice under existing competency IDs. It does not add a duplicate competency or claim that this exercise proves a specific host bridge or firewall implementation.

## Existing coverage inventory

| Area | Existing content | Finding |
|---|---|---|
| TCP/IP, address, DNS, TLS | `foundations.networking.model`, `foundations.networking.ip-subnets`, `foundations.networking.dns-http-tls` and lessons | Strong conceptual coverage for address/route/name/transport/application distinctions. |
| Local container networking | `docker.networking.connect` and `content/docs/docker/networking-and-service-discovery.md` | Covers user-defined bridge networks, service names, port publishing and common connection failures. Example is explicitly not a tested lab; no competency-linked practice exists. |
| Linux namespace and packet path | `kubernetes.networking` and `content/docs/kubernetes/networking-dataplane.md` | Deep lesson covers network namespaces, veth, bridges, routes, CNI, Service forwarding, iptables/nftables, eBPF and safe node evidence. EKS evidence is limited to one observed configuration and is labeled accordingly. |
| Kubernetes network practice | `content/docs/eks/kubernetes-competency-practice.mdx` and node comparison lab | AWS-backed practice checks workload and Service behavior. It requires a cluster and does not provide a repeatable local Linux dataplane investigation. |
| AWS networking | VPC, ECS, EKS and Fargate lessons/practices | Broad service-specific coverage exists, including managed implementation boundaries and cost/safety notes. |

## Data model decision

No new competency ID is justified. The new practice maps to:

- `foundations.networking.model` for identifying address, route, name, transport port and application protocol.
- `foundations.namespaces.inspect` for reading per-process network namespace state.
- `docker.networking.connect` for connecting containers and separating DNS, routing and listener behavior.

The Kubernetes lesson remains responsible for CNI, Service dataplane and NetworkPolicy behavior; the new local exercise does not claim to validate Kubernetes networking.

## Changes made

1. Added a Finch/Docker local practice to create one named network and two disposable containers, test name-based HTTP access, compare namespace IDs and route tables, and diagnose an unbound port.
2. Added the practice to the existing index.
3. Kept the page's trust state at `draft` while recording the exact Finch/runtime and image index versions used for a local run. No contributor verification attribution was added.

## Safety, cost and limits

- No AWS account, credentials, billable cloud resources, host mounts, privileged containers, firewall edits or network reconfiguration are required.
- Cleanup removes only the two named containers and one named network; it does not use global pruning.
- Finch on macOS/Windows runs Linux containers in a managed Linux VM. Its VM is not a security boundary for untrusted workloads, and workstation network interfaces do not show the VM/container dataplane.
- Local name resolution and TCP tests do not prove which bridge, veth, iptables/nftables rules, CNI, eBPF program or Kubernetes Service implementation handled a packet. The learner must report this limit.
- During one Finch run, that installation reported an unknown CNI firewall plugin version and could not confirm bridge-network isolation. This diagnostic is specific to the tested installation; it does not indicate a designed connectivity failure. The broader security constraint remains: this exercise does not establish a local bridge network as an isolation boundary, so it is only a connectivity fixture.

## Validation status

Ran the complete exercise on Finch a7d1a28055983643f2c9f3362d02f3868274fe11 (nerdctl 2.0.3, containerd 2.4.2, runc 1.5.3) on Linux/amd64:

- Network inspection reported `10.4.1.0/24` with gateway `10.4.1.1`.
- The two containers showed distinct network namespace identifiers and both had a default route through `10.4.1.1`.
- The BusyBox probe fetched nginx by container name; requesting port 81 resolved the same address and returned `Connection refused`.
- Both containers and the named network were removed; follow-up `finch ps --all` and `finch network ls` showed no exercise resources.
- Finch emitted an installation-specific warning that its CNI firewall plugin version was unknown and bridge-network isolation could not be confirmed. The practice page identifies the warning's scope and retains the general security limitation. The page remains `draft`; no verification attribution or security-boundary claim is made.
- Website tests passed: 296 tests, 62 suites. The static build completed with 203 pages. It emitted existing non-blocking warnings for a large client chunk, an empty `i18n` collection, and the `/404` route conflict.
- Modified frontmatter parsed as YAML, all three competency IDs resolved, and `git diff --check` passed.

## Next curriculum audit

After review, continue the Phase 4 curriculum audit against the existing competencies, next checking whether distributed-systems resilience and reliability topics have practical evidence paths beyond conceptual lessons. Do not expand the competency graph unless that audit shows a distinct observable skill missing from current IDs.
