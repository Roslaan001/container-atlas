---
title: Kubernetes networking and DNS
description: Follow traffic between Pods and Services and understand CNI, CoreDNS, Ingress and Gateway API.
sidebar:
  order: 3
atlas:
  type: lesson
  status: draft
  last_reviewed: 2026-12-07
  level: beginner
  environment: conceptual
  competencies: [kubernetes.networking]
  references:
    - title: Kubernetes Services, Load Balancing and Networking
      url: https://kubernetes.io/docs/concepts/services-networking/
    - title: DNS for Services and Pods
      url: https://kubernetes.io/docs/concepts/services-networking/dns-pod-service/
    - title: Ingress
      url: https://kubernetes.io/docs/concepts/services-networking/ingress/
    - title: Gateway API
      url: https://gateway-api.sigs.k8s.io/
    - title: Network Policies
      url: https://kubernetes.io/docs/concepts/services-networking/network-policies/
  known_limitations:
    - NetworkPolicy enforcement requires a compatible network implementation; the API object alone may not enforce policy.
---

## Learning objectives

- Explain Pod IPs, Services and service discovery.
- Trace a request from a client to a selected backend Pod.
- Distinguish the Ingress API from the controller and understand Gateway API's role.

## Pod and Service path

Kubernetes networking conventions expect Pods to communicate using Pod IPs without NAT between them, but the cluster's CNI plugin provides the implementation. A **Service** selects matching Pods and presents a stable virtual address/name; endpoints are derived from selected and eligible backends. If selectors do not match labels, the Service may exist without endpoints.

CoreDNS commonly provides cluster DNS. A Service name such as `api` resolves within relevant namespaces; a fully qualified service name follows the cluster's DNS suffix. `localhost` refers to the same Pod network namespace, not another Pod. Network path, policy and listener must all permit traffic.

## Service types and north-south traffic

ClusterIP is a stable in-cluster endpoint. NodePort exposes a port on nodes. LoadBalancer asks the environment/controller for an external load balancer where supported. **Ingress** is an API describing HTTP(S) routing; it needs an ingress controller to implement it. Kubernetes has frozen the Ingress API and recommends Gateway API for future feature development. Gateway API separates roles and provides richer extension points, but a compatible implementation must be installed.

## Troubleshooting

1. Check Pod readiness and labels.
2. Inspect Service selectors and EndpointSlices.
3. Test DNS from a permitted diagnostic Pod.
4. Check whether the application listens on the expected Pod interface/port.
5. Inspect network policies and CNI-specific events/logs.
6. For ingress/gateway, inspect controller status, listeners, routes and backend health.

Example inspection commands include `kubectl get svc,endpointslices -n NAMESPACE` and `kubectl describe service NAME -n NAMESPACE`. They are read-only but the output may reveal internal topology; redact before sharing.

## Security and exercise

A default-allow network is not a security boundary. NetworkPolicy behavior depends on CNI support and policies are additive; design explicit ingress and egress expectations and test them. Exercise: in a local cluster, deploy a web Deployment and ClusterIP Service, check endpoints, then change the label in a disposable manifest and observe the endpoint change. Restore it and remove the named resources.

Next: [configuration and storage](/kubernetes/configuration-and-storage/).

For the implementation behind Pod connectivity, Service forwarding and network-policy enforcement, continue to [Trace the Kubernetes networking data plane](/kubernetes/networking-dataplane/).
