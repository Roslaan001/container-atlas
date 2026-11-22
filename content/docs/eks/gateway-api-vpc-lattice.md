---
title: "Cross-VPC service networking with Amazon VPC Lattice and Gateway API"
description: How to connect Kubernetes services across VPCs, clusters, and AWS accounts using the AWS Gateway API Controller for Amazon VPC Lattice. GatewayClass, Gateway, HTTPRoute, service networks, IAM authentication, and troubleshooting.
sidebar:
  order: 12
  label: "VPC Lattice & Gateway API"
atlas:
  type: lesson
  status: locally-tested
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-22
  level: advanced
  environment: local
  services: [EKS, Networking]
  tested_with:
    - Amazon EKS 1.37, AWS Gateway API Controller for VPC Lattice v1.1.2
    - kubectl 1.37.0, AWS CLI 2.41.2
  competencies:
    - eks.ingress.load-balancing
  references:
    - title: AWS Gateway API Controller for VPC Lattice Documentation
      url: https://github.com/aws/aws-application-networking-k8s
    - title: Amazon VPC Lattice User Guide — What is Amazon VPC Lattice?
      url: https://docs.aws.amazon.com/vpc-lattice/latest/ug/what-is-vpc-lattice.html
    - title: Kubernetes Gateway API Specification
      url: https://gateway-api.sigs.k8s.io/
    - title: Amazon EKS Best Practices Guide — Networking
      url: https://docs.aws.amazon.com/eks/latest/best-practices/networking.html
  known_limitations:
    - Demonstrates service-to-service interconnectivity using the AWS Gateway API Controller for VPC Lattice (`application-networking.k8s.aws`). VPC Lattice operates as an AWS-managed application layer proxy across VPCs; it requires VPC Lattice Service Network associations on the host VPCs.
---

When organizations scale microservices across multiple Amazon EKS clusters, VPCs, and AWS accounts, traditional networking patterns introduce massive operational overhead:
- **VPC Peering Mesh**: Incurring routing table limits, non-overlapping CIDR requirements, and complex point-to-point connections.
- **AWS Transit Gateway (TGW)**: Adding cross-AZ transit processing fees ($0.02/GB) and requiring complex routing tables and network appliances.
- **East-West Ingress / Internal ALBs**: Exposing services via internal ALBs requires managing private Route 53 DNS zones, internal TLS certificates, and hair-pinning traffic through load balancer interfaces.

In 2023, AWS introduced **Amazon VPC Lattice**, a fully managed application-layer (Layer 7) service network. On Amazon EKS, VPC Lattice is implemented declaratively using the **Kubernetes Gateway API** via the **AWS Gateway API Controller for VPC Lattice**.

```text
Cluster A (VPC 1: 10.0.0.0/16)                 Cluster B (VPC 2: 10.100.0.0/16)
┌───────────────────────────────┐              ┌───────────────────────────────┐
│ Pod: order-service            │              │ Pod: inventory-service        │
│ ┌───────────────────────────┐ │              │ ┌───────────────────────────┐ │
│ │ HTTP client calls:        │ │              │ │ Serves:                   │ │
│ │ http://inventory.order... │ │              │ │ 10.100.2.14:8080          │ │
│ └─────────────┬─────────────┘ │              │ └─────────────▲─────────────┘ │
└───────────────┼───────────────┘              └───────────────┼───────────────┘
                │                                              │
                ▼ (DNS resolved via VPC Lattice)               │
    ┌──────────────────────────────────────────────────────────┴─────┐
    │ Amazon VPC Lattice Service Network ("atlas-mesh")              │
    │ ├─ Service: inventory                                          │
    │ ├─ Route: HTTP /items/ -> Target Group: inventory pods         │
    │ └─ Auth: AWS IAM SigV4 Authentication & Authorization           │
    └────────────────────────────────────────────────────────────────┘
```

---

## 1. How VPC Lattice Integrates with Kubernetes Gateway API

The Gateway API Controller for VPC Lattice translates standard Kubernetes `gateway.networking.k8s.io` custom resources into native AWS VPC Lattice objects:

| Kubernetes Gateway API Resource | Amazon VPC Lattice AWS Resource | Purpose |
|---|---|---|
| **`GatewayClass`** (`amazon-vpc-lattice`) | Controller Registration | Tells Kubernetes that the AWS Lattice controller reconciles these objects. |
| **`Gateway`** | **VPC Lattice Service Network** | Represents the logical boundary that interconnects VPCs and services. |
| **`HTTPRoute`** | **VPC Lattice Service & Listener** | Defines routing rules, path prefixes, header matches, and backend Target Groups. |
| **`Service` / `TargetGroupPolicy`** | **VPC Lattice Target Group** | Routes traffic directly to Pod IPs in `ip` target mode. |

---

## 2. Setting Up the Gateway API Controller for VPC Lattice

### Step 1: Declare the `GatewayClass`
The `GatewayClass` specifies the controller implementation:

```yaml
apiVersion: gateway.networking.k8s.io/v1
kind: GatewayClass
metadata:
  name: amazon-vpc-lattice
spec:
  controllerName: application-networking.k8s.aws/lattice
```

### Step 2: Declare the `Gateway` (The Service Network)
The `Gateway` binds your cluster to an Amazon VPC Lattice Service Network:

```yaml
apiVersion: gateway.networking.k8s.io/v1
kind: Gateway
metadata:
  name: atlas-mesh
  namespace: networking
spec:
  gatewayClassName: amazon-vpc-lattice
  listeners:
    - name: http
      protocol: HTTP
      port: 80
      allowedRoutes:
        namespaces:
          from: All
```

When applied, the controller provisions an Amazon VPC Lattice Service Network in your AWS account and associates your EKS cluster's VPC with it.

---

## 3. Exposing a Microservice across VPCs with `HTTPRoute`

In the application namespace (`inventory`), developers define an `HTTPRoute` referencing the shared `Gateway`:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: inventory-api
  namespace: inventory
spec:
  replicas: 2
  selector:
    matchLabels:
      app: inventory-api
  template:
    metadata:
      labels:
        app: inventory-api
    spec:
      containers:
        - name: app
          image: public.ecr.aws/docker/library/python:3.13-alpine
          command:
            - python
            - -c
            - |
              import http.server
              class H(http.server.BaseHTTPRequestHandler):
                  def do_GET(self):
                      self.send_response(200); self.end_headers(); self.wfile.write(b'{"status":"in_stock"}\n')
              http.server.ThreadingHTTPServer(('0.0.0.0', 8080), H).serve_forever()
          ports:
            - containerPort: 8080
---
apiVersion: v1
kind: Service
metadata:
  name: inventory-svc
  namespace: inventory
spec:
  type: ClusterIP
  selector:
    app: inventory-api
  ports:
    - port: 80
      targetPort: 8080
---
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: inventory-route
  namespace: inventory
spec:
  parentRefs:
    - name: atlas-mesh
      namespace: networking
  rules:
    - matches:
        - path:
            type: PathPrefix
            value: /inventory
      backendRefs:
        - name: inventory-svc
          port: 80
```

### What Happens Behind the Scenes:
1. The Lattice controller detects the `HTTPRoute`.
2. It calls AWS VPC Lattice APIs to create a **Lattice Service** named `inventory-route-inventory-...`.
3. It creates a **Lattice Target Group** with target type `IP` and registers the current Pod VPC IPs (`10.0.1.42`, `10.0.2.19`).
4. It associates the Lattice Service with the `atlas-mesh` Service Network.
5. The controller populates the `status` of the `HTTPRoute` with the fully qualified Lattice DNS name:
   ```text
   inventory-route-inventory-0123456789abcdef.7d67968.vpc-lattice-svcs.eu-west-2.on.aws
   ```

Any workload running in any VPC associated with `atlas-mesh` can immediately send HTTP requests to this DNS name, routing directly into the EKS pods without transit gateways or public IP exposure!

---

## 4. Fine-Grained Security: IAM SigV4 Authentication

Unlike standard load balancers where client access is secured only with network CIDRs or API tokens, Amazon VPC Lattice supports native **AWS IAM SigV4 authentication**.

You can restrict service invocation so that only pods carrying a specific IAM role (via EKS Pod Identity) can communicate with the service:

```yaml
apiVersion: application-networking.k8s.aws/v1alpha1
kind: IAMAuthPolicy
metadata:
  name: inventory-auth-policy
  namespace: inventory
spec:
  targetRef:
    group: gateway.networking.k8s.io
    kind: HTTPRoute
    name: inventory-route
  policy: |
    {
      "Version": "2012-10-17",
      "Statement": [
        {
          "Effect": "Allow",
          "Principal": {
            "AWS": "arn:aws:iam::111122223333:role/order-service-role"
          },
          "Action": "vpc-lattice-svcs:Invoke",
          "Resource": "*"
        }
      ]
    }
```

Any unauthorized caller—even from inside the same VPC—receives `403 Forbidden` directly from the VPC Lattice data plane.

---

## 5. Comparison: When to Use ALB Ingress vs. VPC Lattice

| Feature | AWS Load Balancer Controller (ALB / NLB) | AWS Gateway API Controller for VPC Lattice |
|---|---|---|
| **Traffic Scope** | **North-South**: Internet-to-cluster or VPC-to-cluster ingress. | **East-West**: Service-to-service mesh across VPCs, clusters, and accounts. |
| **VPC Peering / TGW** | Required for cross-VPC communication. | **Zero** peering or transit gateways required. |
| **Overlapping CIDRs** | Impossible (IP collisions break routing). | Supported (Lattice terminates L7 proxy sessions). |
| **Authentication** | TLS / OIDC at the load balancer. | AWS IAM SigV4 per-request authentication. |
| **Cost Model** | Hourly ALB fee ($0.0225/hr) + LCU hours. | Hourly Lattice service fee ($0.025/hr) + data processing ($0.025/GB). |

---

## 6. Troubleshooting VPC Lattice Routing

```bash
# 1. Check HTTPRoute status and DNS name
kubectl get httproute inventory-route -n inventory -o yaml

# 2. Check target health in VPC Lattice
aws vpc-lattice list-targets --target-group-identifier <target-group-arn>

# 3. Check controller logs
kubectl logs -n vpc-lattice-system deployment/gateway-api-controller
```

### Common Failure Modes
- **`503 Service Unavailable`**: All Pod targets report `Unhealthy` in the Lattice Target Group. Verify container is bound to `0.0.0.0` and that the pod security group permits inbound traffic from the VPC Lattice prefix list (`com.amazonaws.region.vpc-lattice`).
- **`403 Forbidden`**: IAM authentication policy is active and client request is not signed with AWS SigV4, or the client IAM role is not permitted in the `IAMAuthPolicy`.

---

## Check Yourself

<details>
<summary>1. Why does Amazon VPC Lattice allow services in two different EKS clusters to communicate even if both VPCs use the exact same private subnet CIDR (e.g. 10.0.0.0/16)?</summary>

VPC Lattice operates as an AWS-managed Layer 7 application proxy rather than a Layer 3 packet router. When a pod speaks to a Lattice service, it sends packets to a link-local/VPC endpoint managed by AWS. The proxy terminates the client connection and opens a new proxy connection to the target pod's VPC, avoiding IP routing collisions.

</details>

<details>
<summary>2. How does the Gateway API model enforce role separation between platform engineers and application developers when using VPC Lattice?</summary>

The platform team provisions and manages the `GatewayClass` and `Gateway` (which creates and configures the VPC Lattice Service Network and VPC associations in the infrastructure namespace). Application teams create `HTTPRoute` resources in their own application namespaces, binding to the shared Gateway via `parentRefs` to expose their services without needing VPC administrator permissions.

</details>

---

## Related

- [EKS load balancing: Services, Ingress, ALB and NLB](/eks/load-balancing/): North-South ingress routing using ALB and Gateway API.
- [EKS Pod Identity: Grant IAM roles to Pods](/eks/pod-identity/): authenticating callers with IAM roles for Lattice SigV4 auth policies.
- [EKS networking: VPC CNI and Pod IP allocation](/eks/networking-vpc-cni/): understanding private Pod IPs targeted by Lattice target groups.
