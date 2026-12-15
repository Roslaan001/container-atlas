---
title: Trace the Kubernetes networking data plane
description: Follow a Pod packet through network namespaces, CNI setup, routes, Service forwarding and policy enforcement, while separating Kubernetes APIs from implementation choices.
sidebar:
  order: 10
atlas:
  type: lesson
  status: draft
  last_reviewed: 2026-12-15
  level: intermediate
  environment: conceptual
  competencies: [kubernetes.networking]
  references:
    - title: Kubernetes Services, Load Balancing and Networking
      url: https://kubernetes.io/docs/concepts/services-networking/
    - title: Kubernetes Virtual IPs and Service Proxies
      url: https://kubernetes.io/docs/reference/networking/virtual-ips/
    - title: Kubernetes Network Policies
      url: https://kubernetes.io/docs/concepts/services-networking/network-policies/
    - title: CNI Specification
      url: https://github.com/containernetworking/cni/blob/main/SPEC.md
    - title: Linux network namespaces
      url: https://man7.org/linux/man-pages/man7/network_namespaces.7.html
    - title: Linux veth devices
      url: https://man7.org/linux/man-pages/man4/veth.4.html
    - title: Cilium Kubernetes without kube-proxy
      url: https://docs.cilium.io/en/stable/network/kubernetes/kubeproxy-free/
  known_limitations:
    - The packet paths below show common Linux implementation patterns, not a requirement that every CNI uses veth, a Linux bridge, tunnels, iptables, nftables or eBPF.
    - Node-level inspection commands and access differ by distribution, CNI, kernel and managed service. This lesson does not claim to have inspected a live kernel data plane.
---

## Learning objectives

- Trace a client request from Pod DNS and a Service to the selected endpoint, separating API state from packet forwarding.
- Explain the separate responsibilities of the Pod network namespace, a CNI implementation, the node/network topology, Service proxying and network-policy enforcement.
- Choose safe evidence for a connectivity failure and identify the data that is unavailable in a managed cluster.

Prerequisites: [Kubernetes networking and DNS](/kubernetes/networking-and-dns/), [Linux network namespaces and cgroup limits](/foundations/what-is-a-container/), and [the Linux networking model](/foundations/networking-model/).

## Start with the API view

Kubernetes defines a network model: each Pod has a cluster-wide IP, and Pods can communicate across nodes without requiring application-level port mapping. The API represents workload addresses, Services, EndpointSlices and NetworkPolicies. Kubernetes does not, by itself, implement every packet path described by that model. The container runtime and network implementation on each node provide Pod networking; the Service data plane and policy implementation may be separate components or integrated with the CNI.

This distinction matters during an incident. A `Service` and an `EndpointSlice` describe intended service membership. A successful `kubectl apply` or DNS lookup does not prove that node routes, firewall rules, tunnels, eBPF programs or external routing can deliver packets to a backend.

## Pod network namespaces and CNI setup

Containers in one Pod share the Pod's network namespace: they see the same network interfaces, routes, ports and loopback device. Separate Pods normally have distinct network namespaces and Pod IPs. Linux network namespaces isolate networking resources; they do not alone connect Pods to one another.

On many Linux implementations, a virtual Ethernet pair (veth) connects an interface in the Pod namespace to an interface in the host namespace. A CNI plugin may configure that interface, assign an address, add routes, and connect it to a Linux bridge or another host dataplane. This is a common pattern, not a Kubernetes requirement. Other implementations can use different interfaces and routing designs.

The CNI specification defines a plugin execution protocol for network attachment and removal, including `ADD` and `DEL`. IP address management may be delegated to another plugin. The CNI contract does not prescribe whether Pods use a bridge, an overlay tunnel, direct routing, cloud network interfaces or eBPF forwarding. Inspect the selected implementation's own documentation and node configuration before assuming a path.

```text
Pod A process
  → Pod A network namespace (eth0, Pod IP, routes)
  → commonly a veth pair
  → node network implementation
  → same-node route or cross-node underlay/tunnel
  → Pod B network namespace
```

For a cross-node request, the destination Pod IP may be directly routed, carried through an overlay tunnel, or delivered by a cloud-integrated network. Source NAT may apply at selected boundaries. The CNI design, IPAM mode, routing configuration and provider integration determine these details; there is no universal Kubernetes tunnel or bridge.

## Services add a forwarding data plane

A Service's stable name is resolved by cluster DNS to the Service address (for a ClusterIP Service). EndpointSlices list eligible backend addresses and ports. A Service proxy watches Service and EndpointSlice state and programs forwarding so packets to the Service address reach a backend. The common Kubernetes implementation is `kube-proxy`, which can configure Linux packet-filtering backends such as iptables or nftables. Some network implementations replace or integrate Service handling, including eBPF-based dataplanes. Verify the mode for the actual Kubernetes release and distribution.

The logical flow is:

```text
client resolves Service name
  → connects to Service IP and port
  → node or integrated Service dataplane selects an eligible endpoint
  → CNI/node route carries the packet to the backend Pod IP
  → backend process receives it in the Pod network namespace
```

The Service proxy and Pod connectivity are related but distinct. A Pod IP can be reachable while a Service address is broken; the Service can have no eligible endpoints even when its DNS name resolves; or both can look correct in API state while a route or policy blocks the packet. An eBPF implementation may combine service translation, routing and policy decisions in kernel programs, but the ownership and diagnostic tools remain implementation-specific.

## NetworkPolicy is intent; enforcement is implemented elsewhere

Kubernetes NetworkPolicy objects express ingress and egress rules for selected Pods. Creating a policy object does not guarantee enforcement: the Pod network implementation must support NetworkPolicy. CNI implementations may enforce the policy using kernel packet filtering, eBPF or another dataplane. Policy semantics and supported features can differ across vendor-specific extensions, so distinguish the standard Kubernetes API from implementation-specific policy APIs.

When a connection fails, first establish whether the source and destination Pods are ready, the destination Service selects the expected labels, the EndpointSlice contains ready backends, and DNS returns the expected Service name/address. Then inspect applicable policies and the CNI's health and events. If the API evidence is consistent, authorized node-level checks may include interfaces and routes (`ip -d link`, `ip route`), packet-filtering rules (`nft list ruleset` or the supported iptables tooling), or the CNI's supported eBPF and flow-observation tools. Tool availability, privileges and names vary. Collect read-only evidence; never flush host rules or reconfigure a shared or production node as a diagnostic shortcut.

| Evidence | What it establishes | What it does not establish |
| --- | --- | --- |
| Pod IP and node from `kubectl get pods -o wide` | Kubernetes API's current Pod address and placement | That the node route or packet path is functional |
| Service selector and EndpointSlice addresses/conditions | Which endpoints the API currently exposes | That the Service dataplane has programmed them or can reach them |
| DNS lookup from a permitted client Pod | Name resolution from that client's context | That a TCP connection or policy check will succeed |
| NetworkPolicy objects and selected labels | Policy intent represented in the API | That the installed implementation supports or enforces the policy |
| Node/CNI-specific routes, rules, agent status or flow events | Implementation evidence, when available and authorized | That another node or path has the same state |

## Observe a safe packet path

Use a disposable local Kind or Minikube cluster, or the existing [EKS Kubernetes competency practice](/eks/kubernetes-competency-practice/). Confirm the context before applying or removing any resources. For the existing web workload, collect read-only API evidence:

```sh
kubectl get pods -n atlas-k8s-practice -l app=web -o wide
kubectl get service web -n atlas-k8s-practice -o wide
kubectl get endpointslice -n atlas-k8s-practice \
  -l kubernetes.io/service-name=web -o yaml
kubectl get networkpolicy -n atlas-k8s-practice
```

Trace the Service selector to Pod labels, compare ready EndpointSlice addresses with Pod IPs, and explain the roles of DNS, the Service address and the backend Pod address. In a standard EKS cluster, inspect the documented AWS VPC CNI model. In EKS Auto Mode, node networking is managed by AWS; the Kubernetes API does not expose its node-local forwarding implementation. Do not infer that `aws-node`, kube-proxy, a bridge, or eBPF is running just because the API-level request succeeds.

Keep the context name, the Service and EndpointSlice evidence, one explanation of the likely CNI topology, and the next node-level evidence you would request if the packet still failed. Redact internal addresses and topology before sharing output. The evidence shows what the Kubernetes API reported; it does not prove which kernel program forwarded a packet.

The EKS lab's historical AWS runs cover its existing service request and endpoint behavior. The additional read-only EndpointSlice and NetworkPolicy inspection above was not separately recorded in those runs.

## Further reading

- [Kubernetes networking and DNS](/kubernetes/networking-and-dns/)
- [EKS networking: VPC CNI and Pod IP allocation](/eks/networking-vpc-cni/)
- [EKS Auto Mode networking ownership](/eks/auto-mode-components/)
