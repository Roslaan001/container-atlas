---
title: "ROSA networking & ingress: OpenShift Routes, IngressController, and AWS NLB integration"
description: Complete guide to ingress traffic in Red Hat OpenShift Service on AWS (ROSA). Understand OpenShift Route custom resources, Edge/Passthrough/Re-encrypt TLS termination, the IngressController operator, and automated AWS Network Load Balancer provisioning.
sidebar:
  order: 3
  label: "Ingress & OpenShift Routes"
atlas:
  type: lesson
  status: locally-tested
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-23
  level: intermediate
  environment: local
  services: [ROSA]
  tested_with:
    - OpenShift 4.16
    - AWS CLI 2.41.2
    - kubectl 1.37.0
  competencies:
    - rosa.networking.ingress-routes
  references:
    - title: OpenShift Ingress Operator documentation
      url: https://docs.openshift.com/container-platform/4.16/networking/ingress-operator.html
    - title: Route configuration and TLS termination
      url: https://docs.openshift.com/container-platform/4.16/networking/routes/route-configuration.html
---

In upstream Kubernetes and Amazon EKS, exposing services to external traffic typically involves deploying the AWS Load Balancer Controller, defining Kubernetes `Ingress` resources, or provisioning Gateway API CRDs.

In **Red Hat OpenShift Service on AWS (ROSA)**, ingress traffic is handled natively by the **OpenShift Ingress Operator** using **HAProxy router pods** and **Route custom resources**.

---

## 1. How Ingress Works on ROSA

When a ROSA cluster is created, the Ingress Operator automatically provisions:
1. An **IngressController** named `default`.
2. A deployment of **HAProxy router pods** running on worker (or infrastructure) nodes.
3. An **AWS Network Load Balancer (NLB)** configured with listeners on port 80 and port 443.
4. A **wildcard DNS record** in Amazon Route 53 (e.g. `*.apps.my-cluster.openshift.aws.com`) pointing directly to the AWS NLB.

```mermaid
flowchart LR
    Client["External HTTPS Request\n(api.apps.my-cluster.openshift.aws.com)"]
    DNS["Amazon Route 53\n(*.apps.my-cluster... Wildcard)"]
    NLB["AWS Network Load Balancer (NLB)\n(TCP Ports 80 & 443)"]
    Router["OpenShift Router Pods\n(HAProxy Daemon)"]
    Service["ClusterIP Service"]
    Pods["Application Pods"]

    Client -->|1. Resolve DNS| DNS
    Client -->|2. TCP 443| NLB
    NLB -->|3. Route to NodePort/HostPort| Router
    Router -->|4. Inspect SNI / Host Header| Service
    Service -->|5. Forward to Pod IP| Pods
```

---

## 2. The OpenShift Route Custom Resource

Instead of standard Kubernetes `Ingress`, OpenShift applications define a `Route` (`route.openshift.io/v1`).

### TLS Termination Strategies
OpenShift Routes natively support three TLS termination models:

| TLS Strategy | Encryption Path | Where Certificate Lives | Use Case |
| :--- | :--- | :--- | :--- |
| **Edge** | Client $\xrightarrow{\text{HTTPS}}$ Router $\xrightarrow{\text{HTTP}}$ Pod | Stored in OpenShift Route manifest or default cluster cert | Web apps, public APIs, Microservices |
| **Passthrough** | Client $\xrightarrow{\text{HTTPS}}$ Router $\xrightarrow{\text{HTTPS}}$ Pod | Stored inside container application pod | Zero-trust compliance, mTLS, custom certs |
| **Re-encrypt** | Client $\xrightarrow{\text{HTTPS}}$ Router $\xrightarrow{\text{HTTPS}}$ Pod | Both Router cert and Pod internal CA cert | End-to-end encryption with edge path inspection |

---

## 3. Practical Route Examples

### Example A: Edge Termination with Automated Wildcard DNS
In an Edge-terminated Route, the HAProxy router terminates TLS using the cluster's wildcard certificate and sends unencrypted HTTP traffic to the target service:

```yaml
apiVersion: route.openshift.io/v1
kind: Route
metadata:
  name: order-service
  namespace: ecommerce
spec:
  # Host can be omitted to auto-generate: order-service-ecommerce.apps.cluster-name...
  host: orders.apps.my-rosa-cluster.openshift.aws.com
  to:
    kind: Service
    name: order-service
    weight: 100
  port:
    targetPort: http-8080
  tls:
    termination: edge
    insecureEdgeTerminationPolicy: Redirect
```

`insecureEdgeTerminationPolicy: Redirect` automatically issues an HTTP 301 redirect for all plaintext port 80 traffic to HTTPS port 443.

---

### Example B: Passthrough Termination (End-to-End TLS)
When the application pod terminates its own TLS certificate and handles its own private keys:

```yaml
apiVersion: route.openshift.io/v1
kind: Route
metadata:
  name: secure-vault
  namespace: finance
spec:
  host: vault.apps.my-rosa-cluster.openshift.aws.com
  to:
    kind: Service
    name: vault-service
  port:
    targetPort: https-8443
  tls:
    termination: passthrough
```

The router inspects the **Server Name Indication (SNI)** in the TLS Client Hello handshake and forwards raw TCP packets directly to the pod without decrypting traffic.

---

## 4. Router Sharding: Separating Public and Private Ingress

In enterprise architectures, you frequently need to isolate **public internet-facing APIs** from **internal corporate services**.

In ROSA, this is accomplished via **Router Sharding**:

```mermaid
flowchart TD
    subgraph PublicFlow ["Public Ingress Shard"]
        ExtClient["Public Internet"] --> ExtNLB["Internet-Facing AWS NLB"]
        ExtNLB --> ExtRouter["Public Router (HAProxy)"]
        ExtRouter -->|Only routes tagged exposure=public| PubApp["Public Web App"]
    end

    subgraph InternalFlow ["Private Ingress Shard"]
        IntClient["Corporate VPN / Direct Connect"] --> IntNLB["Internal AWS NLB"]
        IntNLB --> IntRouter["Private Router (HAProxy)"]
        IntRouter -->|Only routes tagged exposure=internal| PrivApp["Internal Database Admin"]
    end
```

### Configuring a Private IngressController
To provision a secondary, internal AWS NLB for private routes:

```yaml
apiVersion: operator.openshift.io/v1
kind: IngressController
metadata:
  name: internal-ingress
  namespace: openshift-ingress-operator
spec:
  domain: internal.apps.my-rosa-cluster.openshift.aws.com
  endpointPublishingStrategy:
    type: LoadBalancerService
    loadBalancer:
      scope: Internal # Creates an Internal AWS NLB in private subnets
  routeSelector:
    matchLabels:
      type: internal
```

Apply this manifest using `oc apply -f internal-ingress.yaml`. The OpenShift Ingress Operator automatically:
1. Calls the AWS API to provision an **Internal AWS Network Load Balancer**.
2. Deploys dedicated HAProxy router pods listening only for Routes matching label `type: internal`.
3. Ensures public users cannot route traffic to internal services even if they discover DNS names.

---

## 5. OpenShift Routes vs. Kubernetes Ingress & AWS Load Balancers

| Feature | OpenShift Routes (ROSA) | Kubernetes Ingress on EKS | AWS Load Balancer Controller (ALB) |
| :--- | :--- | :--- | :--- |
| **API Version** | `route.openshift.io/v1` | `networking.k8s.io/v1` | `networking.k8s.io/v1` (with AWS annotations) |
| **Load Balancer Type** | 1 Shared AWS NLB per IngressController | Requires installing ingress controller (Nginx, Traefik) | 1 AWS Application Load Balancer per Ingress (or grouped) |
| **Cost per Service** | **$0.00** (Multiplexed over shared NLB) | $0.00 (Multiplexed over Nginx) | **US$0.0225/hr + LCU charges per ALB** |
| **Wildcard DNS** | Automatic via Route 53 integration | Manual Route 53 configuration | Manual Route 53 or ExternalDNS |
| **Path-Based Routing** | Supported natively via HAProxy | Supported | Supported natively at ALB layer |
| **mTLS / Passthrough** | Native `passthrough` termination | Dependent on ingress controller | Requires NLB with TCP passthrough |
