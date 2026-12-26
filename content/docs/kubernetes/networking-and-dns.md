---
title: Kubernetes networking and DNS
description: Follow traffic between Pods and Services and understand CNI, CoreDNS, Ingress and Gateway API.
sidebar:
  order: 3
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: beginner
  environment: conceptual
  competencies: [kubernetes.networking]
  references:
    - title: Kubernetes Services, Load Balancing and Networking
      url: https://kubernetes.io/docs/concepts/services-networking/
    - title: Service
      url: https://kubernetes.io/docs/concepts/services-networking/service/
    - title: EndpointSlices
      url: https://kubernetes.io/docs/concepts/services-networking/endpoint-slices/
    - title: DNS for Services and Pods
      url: https://kubernetes.io/docs/concepts/services-networking/dns-pod-service/
    - title: Ingress
      url: https://kubernetes.io/docs/concepts/services-networking/ingress/
    - title: Gateway API
      url: https://kubernetes.io/docs/concepts/services-networking/gateway/
    - title: Network Policies
      url: https://kubernetes.io/docs/concepts/services-networking/network-policies/
  known_limitations:
    - The example Service manifest and kubectl commands were reviewed against Kubernetes documentation rather than executed in a recorded local cluster run.
    - NetworkPolicy enforcement requires a compatible network implementation; the API object alone may not enforce policy.
---

For the exercise, use a disposable local Kubernetes cluster and the example Deployment from [workloads and controllers](/kubernetes/workloads-and-controllers/).

## Learning objectives

- Explain Pod IPs, Services and service discovery.
- Trace a request from a client to a selected backend Pod.
- Distinguish the Ingress API from the controller and understand Gateway API's role.

## Pod and Service path

Each Pod has its own IP. The Kubernetes network model allows Pods to communicate directly using those IPs, subject to network policy. On Linux, a network implementation commonly uses a Container Network Interface (CNI) plugin to configure Pod networking. Pod IPs can change when Pods are replaced. A typical **Service** gives clients a stable IP and DNS name and uses a label selector to identify backend Pods. Kubernetes tracks those backends in **EndpointSlices**, including readiness information. A Service can still have a DNS record when no Pod matches its selector.

CoreDNS commonly provides cluster DNS. A Pod using the cluster's default DNS configuration can resolve the short name `api` for a Service in its own namespace. For another namespace, use a name such as `api.team-a`, or the fully qualified `api.team-a.svc.cluster.local` if the cluster domain is `cluster.local`. Containers in the same Pod can communicate over `localhost`. For a request to reach a different Pod through a Service, the Service must have an eligible endpoint, policy must permit the connection, and the application must listen on its target port.

## Service types and north-south traffic

`ClusterIP` gives clients a stable in-cluster IP. `NodePort` exposes the Service through a port on node addresses. `LoadBalancer` requests a load balancer from a compatible implementation. Its address can be public or private, depending on the environment and configuration.

**Ingress** describes external HTTP(S) routing and requires an Ingress controller. The Ingress API is frozen. **Gateway API** separates infrastructure, listener and route configuration into resources such as `GatewayClass`, `Gateway` and `HTTPRoute`. It requires the relevant API resources and a compatible controller.

## Troubleshooting

1. Check Pod readiness and labels.
2. Inspect Service selectors and EndpointSlices.
3. Test DNS from a permitted diagnostic Pod.
4. Check whether the application listens on the expected Pod interface/port.
5. Inspect network policies and CNI-specific events/logs.
6. For ingress/gateway, inspect controller status, listeners, routes and backend health.

By default, Kubernetes Pod networking allows traffic between Pods and is not a security boundary on its own. With a compatible network implementation, NetworkPolicy can isolate selected Pods for ingress or egress independently. Rules that apply to a Pod are additive. If both directions are isolated, the source's egress and the destination's ingress must both allow the connection.

## Exercise

Save the following as `web-service.yaml` and apply it in the same disposable namespace as the `web` Deployment. Replace `kind-atlas-local` and `atlas-workloads` if you chose different names.

```yaml
apiVersion: v1
kind: Service
metadata:
  name: web
spec:
  selector:
    app: web
  ports:
    - port: 80
      targetPort: http
```

```sh
LOCAL_CONTEXT=kind-atlas-local
WORKLOAD_NAMESPACE=atlas-workloads
kubectl --context "$LOCAL_CONTEXT" -n "$WORKLOAD_NAMESPACE" apply -f web-service.yaml
kubectl --context "$LOCAL_CONTEXT" -n "$WORKLOAD_NAMESPACE" describe service web
kubectl --context "$LOCAL_CONTEXT" -n "$WORKLOAD_NAMESPACE" get endpointslices -l kubernetes.io/service-name=web
```

The Service defaults to `ClusterIP`. Its selector matches the Deployment's Pod labels, and the named `targetPort` matches the `http` port in the Pod template. Record the Service IP and backend endpoints after the two Pods are ready. Change only the Service selector to `app: missing`, reapply the file and check the endpoints again. The backend list should become empty while the Service keeps its IP. Restore the original selector, verify that the endpoints return, and remove the Service, Deployment and namespace you created when finished.

Next: [configuration and storage](/kubernetes/configuration-and-storage/).

For the implementation behind Pod connectivity, Service forwarding and network-policy enforcement, continue to [Trace the Kubernetes networking data plane](/kubernetes/networking-dataplane/).
