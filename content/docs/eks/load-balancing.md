---
title: "EKS load balancing: Services, Ingress, ALB and NLB"
description: Exposing applications on Amazon EKS using Kubernetes Services, Ingress, and the AWS Load Balancer Controller. Understanding ALB vs NLB, IP vs Instance target types, health checks, security groups, and troubleshooting 502/504 errors.
sidebar:
  order: 6
  label: "Load balancing: ALB, NLB and Ingress"
atlas:
  type: lesson
  status: locally-tested
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-22
  level: intermediate
  environment: local
  services: [EKS]
  tested_with:
    - Amazon EKS 1.37, AWS Load Balancer Controller v2.11
    - kubectl 1.37.0, AWS CLI 2.41.2
  competencies:
    - eks.ingress.load-balancing
  references:
    - title: AWS Load Balancer Controller Documentation
      url: https://kubernetes-sigs.github.io/aws-load-balancer-controller/latest/
    - title: Amazon EKS User Guide — Application Load Balancing on Amazon EKS
      url: https://docs.aws.amazon.com/eks/latest/userguide/alb-ingress.html
    - title: Amazon EKS User Guide — Network Load Balancing on Amazon EKS
      url: https://docs.aws.amazon.com/eks/latest/userguide/network-load-balancing.html
    - title: Kubernetes Documentation — Ingress
      url: https://kubernetes.io/docs/concepts/services-networking/ingress/
    - title: Kubernetes Gateway API Specification
      url: https://gateway-api.sigs.k8s.io/
    - title: Amazon EKS User Guide — Configure the Kubernetes Gateway API in EKS Auto Mode
      url: https://docs.aws.amazon.com/eks/latest/userguide/auto-configure-gateway-api.html
  known_limitations:
    - Demonstrates ALB (via Ingress and Gateway API) and NLB (via Service type LoadBalancer and Gateway API TCPRoute) configurations using the AWS Load Balancer Controller and EKS Auto Mode. In standard EKS, the controller must be installed and granted IAM permissions via Pod Identity or IRSA; in EKS Auto Mode, the controller is built into the managed control plane.
    - Application Load Balancers terminate TLS and do not support TLS passthrough. For end-to-end encryption or in-cluster ingress controllers (e.g. Istio, Envoy, or Traefik), use Network Load Balancers with Layer 4 TCP listeners via Gateway API TCPRoute or Service annotations.
---

In Kubernetes, you define abstract network objects: a `Service` or an `Ingress`. On AWS, traffic from the internet or your corporate network enters through physical AWS infrastructure: an **Application Load Balancer (ALB)** or a **Network Load Balancer (NLB)**.

Bridging these two worlds is the job of a controller. Understanding how Kubernetes declarations translate into AWS resources is essential to preventing outages, routing failures, and mysterious `502 Bad Gateway` errors.

```text
Kubernetes API Layer:
  ┌────────────────────────────────────────────────────────┐
  │ Ingress (HTTP L7 Rules)   or   Service (TCP L4 Port)   │
  └───────────────────────────┬────────────────────────────┘
                              │ watched by
                              ▼
Controller Layer:
  ┌────────────────────────────────────────────────────────┐
  │ AWS Load Balancer Controller (or EKS Auto Mode)        │
  └───────────────────────────┬────────────────────────────┘
                              │ calls AWS ELBv2 APIs
                              ▼
AWS Infrastructure Layer:
  ┌────────────────────────────────────────────────────────┐
  │ Application Load Balancer (ALB) or Network LB (NLB)    │
  │ ├─ Listeners (Port 80/443)                             │
  │ ├─ Target Groups (Target Type: "ip" or "instance")     │
  │ └─ Security Groups                                     │
  └───────────────────────────┬────────────────────────────┘
                              │ routes traffic directly to
                              ▼
Pod Layer:
  ┌────────────────────────┐      ┌────────────────────────┐
  │ Pod A (10.0.1.42:8080) │      │ Pod B (10.0.2.19:8080) │
  └────────────────────────┘      └────────────────────────┘
```

---

## 1. Kubernetes Resources vs. AWS Infrastructure

To master EKS load balancing, maintain a clear distinction between the three architectural tiers:

1. **Kubernetes API Resources**:
   - `Service` (`type: ClusterIP`): Purely internal virtual IP within the cluster.
   - `Service` (`type: NodePort`): Exposes a high-numbered port (30000–32767) on every EC2 worker node.
   - `Service` (`type: LoadBalancer`): Declares that this L4 TCP/UDP service needs an external cloud load balancer.
   - `Ingress`: Declares L7 HTTP/HTTPS routing rules (host headers, URL paths, TLS certificates, redirects) that direct traffic to internal `ClusterIP` services.

2. **The Controller Layer**:
   - Kubernetes itself does not know how to provision an AWS load balancer.
   - A controller running in the cluster—the **AWS Load Balancer Controller**—watches the Kubernetes API for `Ingress` objects and `Service` objects with the annotation `service.beta.kubernetes.io/aws-load-balancer-type: external`.
   - When you create an Ingress, the controller calls the AWS Elastic Load Balancing API (`elbv2:CreateLoadBalancer`, `elbv2:CreateTargetGroup`, `elbv2:RegisterTargets`) to create the physical AWS resources.

3. **The AWS Infrastructure Layer**:
   - The actual ALB or NLB created in your AWS account.
   - It runs inside the public or private subnets of your VPC and registers targets based on the controller's instructions.

---

## 2. ALB vs. NLB: Choosing the Right Tool

Amazon EKS supports two modern AWS Elastic Load Balancers:

| Feature | Application Load Balancer (ALB) | Network Load Balancer (NLB) |
|---|---|---|
| **OSI Layer** | **Layer 7** (HTTP, HTTPS, HTTP/2, gRPC) | **Layer 4** (TCP, UDP, TLS) |
| **Kubernetes Primitive** | `Ingress` (via `IngressClass: alb`) | `Service` (`type: LoadBalancer`) |
| **Routing Intelligence** | Path-based (`/api` vs `/static`), Host headers (`app.example.com`), HTTP methods, query params. | IP address and port only. No URL or header awareness. |
| **Latency / Throughput** | Highly scalable with low millisecond latency. | Ultra-low sub-millisecond latency; handles sudden millions of requests/sec without pre-warming. |
| **Static / Elastic IPs** | No. Uses dynamic DNS names (`*.elb.amazonaws.com`). | **Yes.** Can assign static Elastic IPs to each Availability Zone. |
| **Security Features** | AWS WAF integration, AWS Cognito / OIDC authentication at the load balancer. | AWS PrivateLink support, client source IP preservation out of the box. |
| **Cost** | Hourly fee + LCU (Load Balancer Capacity Units). | Hourly fee + NCLU (Network Capacity Units). |

### Rule of Thumb
- Use an **ALB** for web applications, APIs, microservice routing, TLS offloading, and anything requiring HTTP header inspection or path routing.
- Use an **NLB** for raw TCP/UDP streaming, gaming servers, syslog ingestion, workloads requiring static public IPs, or connections exposed across accounts via AWS PrivateLink.

---

## 3. Target Types: `instance` vs. `ip` Mode

When configuring either an ALB or an NLB on EKS, you must choose a **Target Type**. This choice fundamentally changes how packets travel through your AWS VPC:

```text
"instance" mode (Legacy / Indirect):
Internet ──► ALB ──► EC2 Node (NodePort: 31284) ──► kube-proxy (iptables) ──► Pod IP (10.0.1.42)
                           ▲                                ▲
                     Extra VPC hop!               Obscures Client IP!

"ip" mode (VPC CNI Native / Direct):
Internet ──► ALB ──────────────────────────────────────────────────────────► Pod IP (10.0.1.42)
                           ▲
                     Zero extra hops! True end-to-end routing.
```

### 1. `instance` Mode (Indirect Routing)
- The load balancer registers the **EC2 worker node's IP address and a NodePort** as targets in the Target Group.
- When traffic arrives at the node on port 31284, `kube-proxy` on that node intercepts the packet using Linux `iptables` or `ipvs` rules and forwards it across the cluster network to the actual Pod IP (which may be running on a completely different EC2 node!).
- **Disadvantages**:
  - Adds an extra network hop across the VPC between nodes.
  - Load balancer health checks only test whether `kube-proxy` on the node is alive, not whether the specific Pod container is healthy.
  - The client's true IP address is overwritten by the node's IP unless you configure `externalTrafficPolicy: Local` (which can create uneven load distribution if pods aren't evenly spread across all nodes).

### 2. `ip` Mode (Direct Pod Routing)
- Because the AWS VPC CNI assigns real VPC private IP addresses directly to Pods, the AWS Load Balancer Controller registers the **Pod's own VPC IP address and container port** directly as targets in the Target Group!
- Traffic flows directly from the load balancer ENI straight to the Pod's veth interface.
- **Advantages**:
  - **Zero extra hops**: Eliminates `NodePort` and `kube-proxy` indirection.
  - **Direct health checks**: The ALB health checker pings the actual application container directly.
  - **Preserves client IP**: The client's original IP address is preserved natively in the `X-Forwarded-For` header.
  - **Required for Fargate**: AWS Fargate does not support NodePorts; Fargate pods must use `ip` mode.

> [!TIP]
> Always use **`ip` target mode** on Amazon EKS. Specify `alb.ingress.kubernetes.io/target-type: ip` on Ingresses, and `service.beta.kubernetes.io/aws-load-balancer-nlb-target-type: ip` on NLB Services.

---

## 4. Public vs. Internal Load Balancers and Subnet Discovery

Load balancers can be **internet-facing** (public IPv4/IPv6 addresses) or **internal** (reachable only from within your VPC or peered networks).

The AWS Load Balancer Controller automatically selects which subnets to place the load balancer into using **AWS Subnet Tags**:

### Required Subnet Tags

| Load Balancer Type | Subnet Tag Required | Tag Value |
|---|---|---|
| **Public (Internet-facing)** | `kubernetes.io/role/elb` | `1` |
| **Internal (Private)** | `kubernetes.io/role/internal-elb` | `1` |

If these tags are missing, the controller cannot determine which subnets to bind to, and load balancer creation will stall!

### Specifying the Scheme in Manifests

To declare the scheme explicitly:

**For an ALB (Ingress):**
```yaml
metadata:
  annotations:
    alb.ingress.kubernetes.io/scheme: internet-facing  # or "internal"
```

**For an NLB (Service):**
```yaml
metadata:
  annotations:
    service.beta.kubernetes.io/aws-load-balancer-scheme: internet-facing # or "internal"
```

---

## 5. Security Groups and Traffic Flow

When an ALB communicates with pods in `ip` mode, security groups must allow the traffic:

```text
Client (0.0.0.0/0)
       │
       ▼ (Port 80/443)
┌──────────────────────────────┐
│ ALB Security Group           │
└──────────────┬───────────────┘
               │
               ▼ (Port 8080, source: ALB SG)
┌──────────────────────────────┐
│ Node / Pod Security Group    │
└──────────────────────────────┘
```

1. **ALB Security Group**: Controls who can reach the load balancer. For a public website, allow inbound TCP 80 and 443 from `0.0.0.0/0`.
2. **Worker Node / Pod Security Group**: Must allow inbound traffic on your container port (e.g. 8080) **from the ALB Security Group**.

The AWS Load Balancer Controller can automatically manage backend security group rules if you configure:

```yaml
alb.ingress.kubernetes.io/manage-backend-security-group-rules: "true"
```

---

## 6. EKS Auto Mode Differences

In standard EKS, setting up load balancing requires manual cluster configuration:
- You must install the AWS Load Balancer Controller via Helm.
- You must create an IAM role with `AWSLoadBalancerControllerIAMPolicy` and bind it via EKS Pod Identity or IRSA.
- You must tag your VPC subnets.

In **EKS Auto Mode**, AWS simplifies this entirely:
- **Built-in Controller**: The controller is managed by AWS outside your cluster. You do not install any Helm charts or pods into `kube-system`.
- **Pre-configured IngressClasses**: Auto Mode provides an IngressClass named `alb` backed by `eks.amazonaws.com/alb`.
- **`IngressClassParams`**: You configure whether the ALB is internal or public using an `IngressClassParams` custom resource:

```yaml
apiVersion: eks.amazonaws.com/v1
kind: IngressClassParams
metadata:
  name: atlas-alb
spec:
  scheme: internal   # or "internet-facing"
---
apiVersion: networking.k8s.io/v1
kind: IngressClass
metadata:
  name: atlas-alb
spec:
  controller: eks.amazonaws.com/alb
  parameters:
    apiGroup: eks.amazonaws.com
    kind: IngressClassParams
    name: atlas-alb
```

---

## 7. Kubernetes Gateway API vs. Ingress on Amazon EKS

The Kubernetes **Gateway API** (`gateway.networking.k8s.io`) is the open-source successor to the legacy `Ingress` specification. While `Ingress` succeeded at standardizing basic HTTP host and path routing, modern cloud architectures exposed its core limitations:
1. **Monolithic ownership**: Ingress packs listener definitions (ports, TLS certificates, hostnames) and application routing rules (paths, redirects, rewrites) into a single API object. In enterprise teams, cluster infrastructure is managed by platform engineers, while routing rules belong to application teams.
2. **Annotation overload**: Advanced traffic management—such as weighted canary traffic splits, header-based routing, URL rewrites, and CORS—were never standardized in Ingress. Implementations relied on a sprawl of proprietary annotations (e.g. `alb.ingress.kubernetes.io/*`).
3. **Namespace isolation**: Standard Ingress cannot route traffic to backend Services located in different Kubernetes namespaces without non-standard controller hacks.

### The Role-Oriented Gateway API Architecture

The Gateway API resolves these issues by splitting ingress routing across three distinct roles and API objects:

```text
Role: Infrastructure Provider (AWS / EKS)
  └─ GatewayClass (e.g. eks-auto-alb, controllerName: eks.amazonaws.com/gateway-alb)
         │
         ▼
Role: Cluster / Platform Operator
  └─ Gateway (shared infrastructure entry point: listeners, ports 80/443, TLS certs)
         │
         ├─────────────────────────────────────────┐
         ▼                                         ▼
Role: App Team "Checkout"                 Role: App Team "Inventory"
  └─ HTTPRoute (checkout.example.com)       └─ HTTPRoute (inventory.example.com)
     └─ Target Service                         └─ Target Service
```

- **`GatewayClass`**: Defined by the infrastructure provider (or AWS). Specifies the controller implementation that provisions the physical load balancer.
- **`Gateway`**: Defined by cluster operators. Declares listeners (e.g., HTTPS on port 443 with an AWS ACM certificate) and defines which namespaces are allowed to attach routes.
- **`HTTPRoute` / `GRPCRoute` / `TCPRoute`**: Defined by application developers in their own namespaces. Attaches to the shared `Gateway` via `parentRefs` to expose services and define routing logic.

### Gateway API CRDs: AWS-Managed vs. User-Managed

Gateway API resources require Custom Resource Definitions (CRDs) in the `gateway.networking.k8s.io` API group. How these CRDs are installed depends on your EKS architecture:

1. **Standard EKS Clusters**:
   - Gateway API CRDs are **not** installed automatically.
   - Cluster operators must manually install and upgrade the official Kubernetes Gateway API CRDs (standard channel v1) before deploying the AWS Load Balancer Controller Gateway support:
     ```bash
     kubectl apply -f https://github.com/kubernetes-sigs/gateway-api/releases/download/v1.2.0/standard-install.yaml
     ```

2. **EKS Auto Mode Clusters**:
   - Activating Elastic Load Balancing (`elasticLoadBalancing: { enabled: true }`) enables the core Auto Mode load-balancing capability (for Ingress and Service resources), but it **does not automatically install or manage Gateway API CRDs**, nor does it turn on Gateway API.
   - You enable the Kubernetes Gateway API on an EKS Auto Mode cluster through the `gatewayApi.crds.managed` field under `kubernetesNetworkConfig.elasticLoadBalancing` (see [AWS documentation: Configure the Kubernetes Gateway API in EKS Auto Mode](https://docs.aws.amazon.com/eks/latest/userguide/auto-configure-gateway-api.html)). The presence of this configuration is what turns Gateway API on, and its value specifies who owns the CRD lifecycle:
     - **`gatewayApi.crds.managed: true` (Managed)**: AWS installs, upgrades, and manages the lifecycle of the standard Gateway API CRDs (`gatewayclasses`, `gateways`, `httproutes`, `grpcroutes`, `referencegrants`, `tcproutes`, `udproutes`) at Gateway API `v1` on your behalf. If your cluster already has Gateway API CRDs installed, they must already be at `v1`; if they are at an earlier version (such as legacy `v1alpha2` or `v1beta1`), the operation is rejected and no changes are made to prevent breaking existing components.
     - **`gatewayApi.crds.managed: false` (Unmanaged)**: Turns Gateway API on while keeping ownership of the CRDs with the cluster operator. AWS will not install, update, or modify Gateway API CRDs; you install and upgrade them yourself via GitOps or `kubectl apply`. This allows third-party controllers (such as Envoy Gateway or Istio) to coexist without AWS overwriting schemas, and provides a gradual path if migrating existing Gateway API setups.
   - To enable Gateway API with AWS-managed CRDs via the AWS CLI:
     ```bash
     aws eks update-cluster-config \
       --name my-cluster \
       --kubernetes-network-config '{"elasticLoadBalancing":{"enabled":true,"gatewayApi":{"crds":{"managed":true}}}}'
     ```
   - To enable Gateway API while retaining operator CRD ownership (unmanaged mode):
     ```bash
     aws eks update-cluster-config \
       --name my-cluster \
       --kubernetes-network-config '{"elasticLoadBalancing":{"enabled":true,"gatewayApi":{"crds":{"managed":false}}}}'
     ```

> [!IMPORTANT]
> **Pre-Flight Verification and Prerequisites**:
> 1. **Auto Mode Requirement**: The cluster must have EKS Auto Mode and Elastic Load Balancing enabled (`elasticLoadBalancing.enabled: true`), and Gateway API must be explicitly activated by setting `gatewayApi.crds.managed` to either `true` or `false`.
> 2. **CRD Conflict Prevention**: If you previously installed user-managed or older experimental Gateway API CRDs (such as `v1alpha2` or `v1beta1`), you must upgrade them to `v1` before switching `gatewayApi.crds.managed` to `true`, otherwise the EKS API update will be rejected.
> 3. **Verify CRD Presence**: Always verify that the Gateway API CRDs exist in your cluster before applying any `GatewayClass`, `Gateway`, or `HTTPRoute` manifests:
>    ```bash
>    kubectl get crd | grep gateway.networking.k8s.io
>    ```
>    If this command returns empty, applying Gateway API resources will fail immediately with:
>    `error: unable to recognize: no matches for kind "GatewayClass" in version "gateway.networking.k8s.io/v1"`.

### EKS Auto Mode GatewayClass Controller Names

In EKS Auto Mode, do not confuse `IngressClass` with `GatewayClass`:
- **`IngressClass`**: Auto Mode's built-in Ingress controller uses `controller: eks.amazonaws.com/alb`. This string is strictly valid for `IngressClass.spec.controller`.
- **`GatewayClass`**: Auto Mode's built-in Gateway API controllers require dedicated, purpose-built controller strings:
  - **Application Load Balancers (L7)**: `controllerName: eks.amazonaws.com/gateway-alb`
  - **Network Load Balancers (L4)**: `controllerName: eks.amazonaws.com/gateway-nlb`

> [!WARNING]
> **Common Misconfiguration**: Specifying the Ingress controller string (`eks.amazonaws.com/alb`) inside a `GatewayClass` is invalid. The EKS Auto Mode Gateway controller only reconciles `eks.amazonaws.com/gateway-alb` and `eks.amazonaws.com/gateway-nlb`. If `eks.amazonaws.com/alb` is mistakenly passed in `spec.controllerName`, the `GatewayClass` status will remain unprogrammed, and no AWS load balancer infrastructure will be provisioned.

### Practical Implementation: GatewayClass, Gateway and HTTPRoute

Here is an end-to-end declarative configuration for EKS Auto Mode:

#### 1. Define the GatewayClass
```yaml
apiVersion: gateway.networking.k8s.io/v1
kind: GatewayClass
metadata:
  name: eks-auto-alb
spec:
  controllerName: eks.amazonaws.com/gateway-alb
```

#### 2. Deploy the Shared Gateway (Platform Operator)
```yaml
apiVersion: gateway.networking.k8s.io/v1
kind: Gateway
metadata:
  name: shared-alb-gateway
  namespace: infra
spec:
  gatewayClassName: eks-auto-alb
  listeners:
    - name: http
      protocol: HTTP
      port: 80
      allowedRoutes:
        namespaces:
          from: All
    - name: https
      protocol: HTTPS
      port: 443
      tls:
        mode: Terminate
        certificateRefs:
          - group: ""
            kind: Secret
            name: example-tls-cert
      allowedRoutes:
        namespaces:
          from: All
```

#### 3. Attach an HTTPRoute with Native Traffic Splitting (Application Team)
With Gateway API, traffic splitting (such as routing 90% of requests to v1 and 10% to a v2 canary) is native Kubernetes YAML, requiring zero provider-specific annotations:

```yaml
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: store-route
  namespace: store
spec:
  parentRefs:
    - name: shared-alb-gateway
      namespace: infra
      sectionName: http
  hostnames:
    - store.example.com
  rules:
    - matches:
        - path:
            type: PathPrefix
            value: /products
      backendRefs:
        - name: store-v1
          port: 8080
          weight: 90
        - name: store-v2
          port: 8080
          weight: 10
```

### Supported Capabilities vs. Boundaries

When evaluating Gateway API capabilities on Amazon EKS, distinguish between upstream standards and AWS infrastructure behavior:

1. **Standard Gateway API Specification vs. Auto Mode Implementation**:
   - The upstream specification (`gateway.networking.k8s.io`) defines multiple route types: `HTTPRoute`, `GRPCRoute`, `TCPRoute`, `UDPRoute`, `TLSRoute`, and `ReferenceGrant`.
   - **Supported Route Types in EKS Auto Mode**:
     - `HTTPRoute` (`gateway.networking.k8s.io/v1`): Layer 7 HTTP/HTTPS host, path, header matching, and weighted canary splitting.
     - `GRPCRoute` (`gateway.networking.k8s.io/v1`): Layer 7 gRPC service and method routing.
     - `TCPRoute` (`gateway.networking.k8s.io/v1alpha2`): Layer 4 TCP byte stream routing.
     - `UDPRoute` (`gateway.networking.k8s.io/v1alpha2`): Layer 4 UDP packet stream routing.
   - **Unsupported Route Type: `TLSRoute`**:
     - Upstream Kubernetes Gateway API includes an experimental `TLSRoute` resource designed for routing based on TLS Server Name Indication (SNI) without terminating TLS.
     - **`TLSRoute` is NOT supported in EKS Auto Mode.** The Auto Mode controller does not reconcile `TLSRoute` objects. If you require TLS passthrough to in-cluster workloads, you must use a Layer 4 NLB with `TCPRoute` (detailed below).

2. **TLS Termination vs. TLS Passthrough in EKS Auto Mode**:
   - **TLS Termination at the Load Balancer**:
     - **Application Load Balancer (`eks.amazonaws.com/gateway-alb`)**: Supports TLS termination on HTTPS listeners (port 443) using AWS Certificate Manager (ACM) certificates. ALB is strictly a Layer 7 proxy; it **does NOT support TLS Passthrough** because it must decrypt traffic to inspect HTTP headers, paths, and cookies for routing.
     - **Network Load Balancer (`eks.amazonaws.com/gateway-nlb`)**: Supports TLS termination on TLS listeners using ACM certificates, offloading crypto operations from cluster nodes.
   - **Layer 4 TLS Stream Forwarding (Passthrough)**:
     - An NLB with a standard **TCP listener** can forward raw, encrypted TCP bitstreams directly to backend pods or an in-cluster ingress controller (such as Istio Ingress Gateway, Envoy, or Traefik) without terminating TLS at the AWS boundary.
     - In EKS Auto Mode, this passthrough pattern is achieved using **`TCPRoute`**, not `TLSRoute`.

3. **AWS Extension Resources (`gateway.k8s.aws/v1`)**:
   - To configure AWS-specific load balancer behavior without untyped annotations, EKS Auto Mode natively supports the AWS extension CRDs (see [AWS documentation: Configure the Kubernetes Gateway API in EKS Auto Mode](https://docs.aws.amazon.com/eks/latest/userguide/auto-configure-gateway-api.html)):
     - **`TargetGroupConfiguration`**: Configures target group properties, including health checks, deregistration delays, and target stickiness, at the Kubernetes Service level.
     - **`LoadBalancerConfiguration`**: Configures listener and load balancer properties, such as subnet placement, security groups, and access logs, at the `Gateway` or `GatewayClass` level.
     - **`ListenerRuleConfiguration`**: Extends `HTTPRoute` and `GRPCRoute` with AWS-specific routing behaviors, including user authentication through Amazon Cognito or OpenID Connect (OIDC).

4. **Capabilities Requiring Additional Configuration or Not Supported**:
   - **Advanced L7 Transforms**: Arbitrary regex URL rewrites, custom Lua scripting, or client request header transformations exceeding AWS ELBv2 limits are rejected by the controller.
   - **Cross-VPC / Cross-Account Service Mesh**: EKS Auto Mode's local ALB and NLB controllers manage perimeter ingress into a single cluster VPC. Cross-VPC or cross-cluster service networking requires **Amazon VPC Lattice** via the **AWS Gateway API Controller for VPC Lattice** (`application-networking.k8s.aws`). See [Cross-VPC service networking with Amazon VPC Lattice and Gateway API](/eks/gateway-api-vpc-lattice/).

### Overcoming Limitations: End-to-End TLS Passthrough with NLB and TCPRoute

When an application requires true end-to-end encryption—such as mutual TLS (mTLS) with client certificate verification, strict compliance requirements (PCI-DSS, HIPAA), or when chaining an in-cluster ingress controller like **Istio Ingress Gateway**, **Envoy**, or **Traefik**—an Application Load Balancer cannot be used because it terminates TLS at the AWS edge. Furthermore, because EKS Auto Mode does not support upstream `TLSRoute`, you cannot use SNI-based TLS routing at the cloud load balancer layer.

To achieve end-to-end TLS passthrough in EKS Auto Mode, configure a **Network Load Balancer** with a **Layer 4 TCP listener** and bind a **`TCPRoute`**:

#### 1. Define the NLB GatewayClass
```yaml
apiVersion: gateway.networking.k8s.io/v1
kind: GatewayClass
metadata:
  name: eks-auto-nlb
spec:
  controllerName: eks.amazonaws.com/gateway-nlb
```

#### 2. Deploy the Layer 4 Stream Gateway
```yaml
apiVersion: gateway.networking.k8s.io/v1
kind: Gateway
metadata:
  name: passthrough-nlb-gateway
  namespace: ingress-system
spec:
  gatewayClassName: eks-auto-nlb
  listeners:
    - name: tls-stream
      protocol: TCP
      port: 443
      allowedRoutes:
        namespaces:
          from: All
```

#### 3. Attach a TCPRoute Direct to In-Cluster Ingress
```yaml
apiVersion: gateway.networking.k8s.io/v1alpha2
kind: TCPRoute
metadata:
  name: istio-passthrough-route
  namespace: ingress-system
spec:
  parentRefs:
    - name: passthrough-nlb-gateway
      sectionName: tls-stream
  rules:
    - backendRefs:
        - name: istio-ingressgateway
          port: 8443
```

> [!NOTE]
> Under this pattern, the AWS Network Load Balancer routes raw TCP packets directly to the in-cluster pods using target type `ip`. The encrypted TLS handshake terminates entirely inside your Kubernetes pods or service mesh, preserving client certificates and satisfying end-to-end encryption compliance.

### Comparison: When to Use Ingress vs. Gateway API

| Capability | Ingress (`networking.k8s.io/v1`) | Gateway API (`gateway.networking.k8s.io`) |
|---|---|---|
| **Specification Status** | Frozen (GA, maintenance mode) | Active (GA, the official standard for new routing features) |
| **Operational Model** | Monolithic: 1 YAML file per team | Role-oriented: separation between Platform (`Gateway`) and Dev (`HTTPRoute`) |
| **Multi-Tenancy** | Weak: routing is constrained to the Ingress namespace | Strong: cross-namespace routing via `ReferenceGrant` and route selectors |
| **Traffic Splitting (Canary)** | Non-standard vendor annotations | First-class declarative `weight` under `backendRefs` |
| **Supported Route Types** | Single monolithic `Ingress` object | `HTTPRoute`, `GRPCRoute`, `TCPRoute`, `UDPRoute` (Note: `TLSRoute` is unsupported in Auto Mode) |
| **Protocols & TLS Handling** | HTTP, HTTPS (TLS termination only) | HTTP, HTTPS, gRPC, raw TCP, UDP. TLS termination at ALB/NLB. TLS passthrough supported exclusively via NLB Layer 4 TCP streaming (`TCPRoute`), not `TLSRoute`. |
| **EKS Auto Mode Integration** | Built-in via `IngressClass: alb` (`controller: eks.amazonaws.com/alb`) | Built-in via `GatewayClass` (`controllerName: eks.amazonaws.com/gateway-alb` or `eks.amazonaws.com/gateway-nlb`) |
| **CRD Management** | In-tree Kubernetes API (no CRDs needed) | Configured via `gatewayApi.crds.managed` in Auto Mode (`true` = AWS-managed, `false` = user-managed); manually installed in Standard EKS |
| **Portability** | Low (heavy reliance on vendor annotations) | High (declarative filters, matches, and weights) |

> [!TIP]
> **Decision Rule**: Use **Ingress** if you have existing, working Helm charts or simple single-namespace applications with straightforward path routing. Adopt **Gateway API** for all new architectures, multi-tenant clusters where multiple teams share a public load balancer, or where you require declarative canary traffic shifting and gRPC routing.

---

## 8. Health Checks and Connection Draining

A frequent cause of production deployment failures is load balancer health check and draining misconfiguration.

### Health Check Configuration

By default, an ALB issues an HTTP GET request to `/` every 15 seconds. If your application returns `404 Not Found` or a `301 Redirect` on `/`, the ALB marks all targets **Unhealthy** and responds to clients with `502 Bad Gateway`!

Always configure an explicit health check path and status codes:

```yaml
alb.ingress.kubernetes.io/healthcheck-path: /healthz
alb.ingress.kubernetes.io/healthcheck-interval-seconds: '10'
alb.ingress.kubernetes.io/healthcheck-timeout-seconds: '5'
alb.ingress.kubernetes.io/healthy-threshold-count: '2'
alb.ingress.kubernetes.io/unhealthy-threshold-count: '2'
alb.ingress.kubernetes.io/success-codes: '200'
```

### Connection Draining (`deregistration_delay.timeout_seconds`)

When a Pod is deleted during a deployment rollout:
1. Kubernetes sends `SIGTERM` to the container.
2. The AWS Load Balancer Controller tells the Target Group to deregister the Pod IP.
3. The Target Group enters **draining** state, waiting for active in-flight requests to complete.

The default AWS deregistration delay is **300 seconds (5 minutes)**. On EKS, this is too slow and causes rollouts to drag out. Reduce it using target group attributes:

```yaml
alb.ingress.kubernetes.io/target-group-attributes: deregistration_delay.timeout_seconds=30
```

> [!IMPORTANT]
> Ensure your Pod's `terminationGracePeriodSeconds` (default: 30s) is slightly longer than the deregistration delay, and include a `preStop` hook so the container does not terminate immediately upon receiving `SIGTERM` before the load balancer stops sending new requests! See [Handle SIGTERM](/practices/handle-sigterm/).

---

## 9. Common Failure Modes and Troubleshooting Methodology

When load balancing fails, use this diagnostic matrix:

| Failure Mode | Root Cause | How to Diagnose | Resolution |
|---|---|---|---|
| **ALB never provisions / Ingress Address stays empty** | Controller not running, lacking IAM permissions, or subnets lack `kubernetes.io/role/elb` tags. | `kubectl logs -n kube-system deployment/aws-load-balancer-controller`<br>`kubectl describe ingress <name>` | Verify controller IAM role has `elasticloadbalancing:CreateLoadBalancer`. Add subnet role tags. |
| **HTTP `502 Bad Gateway`** | Container is listening on `127.0.0.1` instead of `0.0.0.0`, or health check path returns 404/500. | `aws elbv2 describe-target-health --target-group-arn <arn>` | Check target health descriptions. Ensure app listens on all interfaces (`0.0.0.0`) and healthcheck path is valid. |
| **HTTP `504 Gateway Timeout`** | Security group on worker node blocks inbound traffic from ALB security group. | Inspect VPC Security Group inbound rules for node / pod. | Allow inbound traffic on container port from ALB security group ID. |
| **Reachable internally, unreachable externally** | ALB deployed with `scheme: internal`, or public subnet route table missing route `0.0.0.0/0 -> igw-...`. | `aws ec2 describe-route-tables --filters Name=association.subnet-id,Values=<subnet-id>` | Add Internet Gateway route to public subnets; set `scheme: internet-facing`. |
| **Targets report `Target.InvalidState` on Fargate** | Configured `target-type: instance` on Fargate. | Fargate does not support NodePorts. | Set `alb.ingress.kubernetes.io/target-type: ip`. |

---

## 10. Practical Exercises: Declarative Load Balancing

### Exercise 1: Expose an HTTP Service with an Application Load Balancer

Create a file named `alb-demo.yaml`:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: demo-web
  namespace: default
spec:
  replicas: 2
  selector:
    matchLabels:
      app: demo-web
  template:
    metadata:
      labels:
        app: demo-web
    spec:
      containers:
        - name: web
          image: public.ecr.aws/docker/library/python:3.13-alpine
          command:
            - python
            - -c
            - |
              import http.server
              class H(http.server.BaseHTTPRequestHandler):
                  def do_GET(self):
                      if self.path == '/healthz':
                          self.send_response(200); self.end_headers(); self.wfile.write(b'OK')
                      else:
                          self.send_response(200); self.end_headers(); self.wfile.write(b'Atlas ALB Service Online\n')
              http.server.ThreadingHTTPServer(('0.0.0.0', 8080), H).serve_forever()
          ports:
            - containerPort: 8080
          readinessProbe:
            httpGet:
              path: /healthz
              port: 8080
---
apiVersion: v1
kind: Service
metadata:
  name: demo-web-svc
  namespace: default
spec:
  type: ClusterIP
  selector:
    app: demo-web
  ports:
    - port: 80
      targetPort: 8080
---
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: demo-web-ingress
  namespace: default
  annotations:
    alb.ingress.kubernetes.io/scheme: internet-facing
    alb.ingress.kubernetes.io/target-type: ip
    alb.ingress.kubernetes.io/healthcheck-path: /healthz
    alb.ingress.kubernetes.io/target-group-attributes: deregistration_delay.timeout_seconds=30
spec:
  ingressClassName: alb
  rules:
    - http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service:
                name: demo-web-svc
                port:
                  number: 80
```

Apply and watch the controller provision the ALB:

```bash
kubectl apply -f alb-demo.yaml
kubectl get ingress demo-web-ingress -w
```

Once the `ADDRESS` field populates with `k8s-default-demowebi-*.elb.amazonaws.com`, query the endpoint:

```bash
curl http://<ALB-ADDRESS>/
```

### Exercise 2: Expose a TCP Service with a Network Load Balancer (NLB)

Create a file named `nlb-demo.yaml`:

```yaml
apiVersion: v1
kind: Service
metadata:
  name: demo-nlb-svc
  namespace: default
  annotations:
    service.beta.kubernetes.io/aws-load-balancer-type: external
    service.beta.kubernetes.io/aws-load-balancer-nlb-target-type: ip
    service.beta.kubernetes.io/aws-load-balancer-scheme: internet-facing
spec:
  type: LoadBalancer
  selector:
    app: demo-web
  ports:
    - name: http
      port: 80
      targetPort: 8080
```

Apply and inspect the generated NLB:

```bash
kubectl apply -f nlb-demo.yaml
kubectl get service demo-nlb-svc -w
```

---

## Check Yourself

<details>
<summary>1. An engineer configures an Ingress with <code>alb.ingress.kubernetes.io/target-type: instance</code>. The cluster runs on AWS Fargate. Why does the ALB fail to register targets?</summary>

AWS Fargate runs serverless pods without dedicated EC2 worker nodes. Fargate nodes do not expose `NodePort` interfaces and cannot be addressed as EC2 instance IDs in AWS Target Groups. Fargate workloads must always use **`ip` target mode** (`alb.ingress.kubernetes.io/target-type: ip`), which allows the ALB to route directly to the Pod's private VPC IP address.

</details>

<details>
<summary>2. A web application returns <code>502 Bad Gateway</code> when reached through an ALB. <code>kubectl get pods</code> shows all pods are Running and Ready. What is the most likely cause?</summary>

The most common causes are:
1. The application inside the container is bound only to `127.0.0.1` (localhost) rather than `0.0.0.0` (all interfaces), rejecting connections arriving over the VPC network.
2. The ALB's configured `healthcheck-path` returns a non-2xx status code (e.g. 404 or 301 redirect), causing the AWS Target Group to mark the targets Unhealthy even though Kubernetes readiness probes are passing.
3. The worker node or pod security group does not permit inbound TCP traffic on the container port from the ALB security group.

</details>

<details>
<summary>3. Why is reducing <code>deregistration_delay.timeout_seconds</code> from 300 to 30 recommended on EKS?</summary>

The default AWS ALB connection draining delay is 300 seconds (5 minutes). When rolling out a new deployment or draining a node, Kubernetes terminates old pods. If the target group waits 5 minutes to deregister each pod, rolling updates will take an unacceptably long time to complete. Reducing the delay to 15–30 seconds allows the load balancer to quickly stop sending new connections to departing pods while giving in-flight HTTP requests sufficient time to complete.

</details>

---

## Related

- [Kubernetes workloads: Pods, Deployments and Services](/eks/workloads/): foundational workload primitives behind the load balancer.
- [EKS networking: VPC CNI and Pod IP allocation](/eks/networking-vpc-cni/): how Pods get the VPC IP addresses targeted by `ip` mode.
- [Handle SIGTERM gracefully](/practices/handle-sigterm/): coordinate container shutdowns with load balancer connection draining.
- [Tune ECS and EKS load balancers for zero-downtime deployments](/practices/ecs-load-balancer-tuning/): in-depth target group tuning.
