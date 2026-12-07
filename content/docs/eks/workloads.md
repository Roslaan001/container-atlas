---
title: "Kubernetes workloads: Pods, Deployments and Services"
description: How Pods, Deployments, ReplicaSets, and Services fit together on Amazon EKS. Declarative manifests, rolling updates, rollbacks, Service discovery, selector matching, and troubleshooting failed deployments.
sidebar:
  order: 4
  label: "Workloads: Pods, Deployments, Services"
atlas:
  type: lesson
  status: locally-tested
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-22
  level: beginner
  environment: local
  services: [EKS]
  tested_with:
    - Kubernetes 1.37.0, kubectl 1.37.0
    - Python 3.13-alpine, nginx:alpine images
  competencies:
    - eks.concepts.workloads
  references:
    - title: Kubernetes Documentation — Pods
      url: https://kubernetes.io/docs/concepts/workloads/pods/
    - title: Kubernetes Documentation — Deployments
      url: https://kubernetes.io/docs/concepts/workloads/controllers/deployment/
    - title: Kubernetes Documentation — Services
      url: https://kubernetes.io/docs/concepts/services-networking/service/
    - title: Amazon EKS Best Practices Guide — Workload Management
      url: https://docs.aws.amazon.com/eks/latest/best-practices/scale-workloads.html
  known_limitations:
    - Exercises demonstrate core Kubernetes workload primitives and lifecycle management applicable to all standard and Auto Mode EKS clusters. Load balancer integration with AWS ALB/NLB controllers is introduced conceptually here and detailed in the EKS load balancing guide.
---

When teams begin working with Amazon EKS, the initial conceptual hurdle is understanding that **you do not run or manage containers directly**. In Kubernetes, the container is wrapped in a **Pod**, the Pod is managed by a **Deployment** through a **ReplicaSet**, and network traffic reaches the Pod through a **Service**.

Understanding this separation of concerns is what makes Kubernetes reliable: each layer solves a specific operational problem that running bare containers cannot solve on its own.

```text
┌─────────────────────────────────────────────────────────────┐
│ Deployment (manages rollout history & desired replica count) │
└──────────────────────────────┬──────────────────────────────┘
                               │ creates / manages
                               ▼
┌─────────────────────────────────────────────────────────────┐
│ ReplicaSet (ensures exact N pods exist with current image)   │
└──────────────────────────────┬──────────────────────────────┘
                               │ reconciles
            ┌──────────────────┴──────────────────┐
            ▼                                     ▼
┌───────────────────────┐             ┌───────────────────────┐
│ Pod: web-7bf48-abcde  │             │ Pod: web-7bf48-fghij  │
│ IP: 10.96.1.14        │             │ IP: 10.96.2.22        │
│ ┌───────────────────┐ │             │ ┌───────────────────┐ │
│ │ Container: nginx  │ │             │ │ Container: nginx  │ │
│ └───────────────────┘ │             │ └───────────────────┘ │
└───────────▲───────────┘             └───────────▲───────────┘
            │                                     │
            └──────────────────┬──────────────────┘
                               │ tracked in EndpointSlice
                               │
            ┌──────────────────┴──────────────────┐
            │ Service: web (ClusterIP: 172.20.0.8)│
            │ DNS: web.default.svc.cluster.local   │
            └─────────────────────────────────────┘
```

---

## 1. What a Pod Is (and Why It's Mortal)

A **Pod** is the smallest deployable unit in Kubernetes. It represents a single instance of a running process in your cluster, but it is not simply a container:

1. **Shared Network Namespace**: All containers within a Pod share the same network namespace, IP address, and port space. Container A can communicate with Container B inside the same Pod over `localhost` (`127.0.0.1`).
2. **Shared Storage Volumes**: Containers in a Pod can mount the same shared volume (such as an `emptyDir` scratch disk or a persistent volume), allowing one container to write files that another reads.
3. **Atomic Scheduling**: All containers belonging to a Pod are guaranteed to be scheduled onto the exact same EC2 worker node.

### Why Pods are Mortal

Pods are ephemeral by design:
- If a Pod's underlying EC2 worker node fails or is terminated by EKS Auto Mode or Karpenter during consolidation, the Pod dies with it.
- When a Pod crashes or completes its process, Kubernetes does not resurrect the exact same Pod object on another node.
- **A Pod IP is never permanent.** Every time a Pod restarts, reschedules, or updates, it receives a completely new IP address from the VPC subnet.

Because of this, **you should almost never create standalone Pods directly** (`kind: Pod`) in production. If an EC2 instance reboots or is replaced, standalone Pods will disappear permanently and will never be recreated.

---

## 2. Controllers and the Reconciliation Loop

In Kubernetes, automation is driven by the **reconciliation loop** running inside the `kube-controller-manager`:

$$\text{Current State} \xrightarrow[\text{reconcile}]{\text{controller}} \text{Desired State}$$

1. You declare the **desired state** in a declarative YAML manifest (e.g. "ensure 3 replicas of `nginx:1.27-alpine` are always running").
2. You submit the manifest to the EKS control plane using `kubectl apply -f <manifest>.yaml`.
3. The controller continuously observes the **actual state** of the cluster.
4. If a node crashes and only 2 replicas remain, the controller detects the disparity and issues an instruction to schedule a 3rd Pod.
5. If you change the image tag to `nginx:1.28-alpine`, the controller begins a rolling update to move from the old state to the new state.

### Declarative (`kubectl apply`) vs Imperative (`kubectl run`)

In development, engineers sometimes run imperative commands like `kubectl run test --image=busybox` or `kubectl scale deployment web --replicas=5`. 

In production, imperative commands create **drift**: the cluster state no longer matches what is checked into source control. Always write declarative manifests and apply them:

```bash
kubectl apply -f deployment.yaml
```

Declarative manifests can be reviewed in git (GitOps), validated by linters before applying, and audited when incidents occur.

---

## 3. Deployments and ReplicaSets

A **Deployment** (`kind: Deployment`) manages stateless applications. It does not manage Pods directly; instead, it manages **ReplicaSets**:

- A **ReplicaSet** guarantees that a specific number of identical Pods are running at any given moment.
- A **Deployment** manages the lifecycle of ReplicaSets. When you update an application, the Deployment creates a *new* ReplicaSet for the new version while keeping the *old* ReplicaSet intact so you can roll back.

### The Rolling Update Mechanism

When you update a Deployment (e.g. changing an environment variable or image tag), Kubernetes executes a **Rolling Update**:

```yaml
spec:
  replicas: 4
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxSurge: 25%         # Maximum extra pods created above desired count (1 extra pod)
      maxUnavailable: 25%   # Maximum pods that can be taken down during rollout (1 pod)
```

1. The Deployment controller creates a new ReplicaSet (`web-hash2`) with desired count set to 1.
2. A new Pod is scheduled and launched.
3. Once the new Pod passes its **readiness probe**, Kubernetes adds it to the Service endpoints and decreases the old ReplicaSet (`web-hash1`) desired count from 4 to 3.
4. This continues incrementally until all 4 pods belong to the new ReplicaSet.

> [!IMPORTANT]
> A rolling update is only safe if your Pod defines a **readiness probe** (`readinessProbe`). Without a readiness probe, Kubernetes assumes a container is ready to accept traffic the millisecond its process starts. If your app takes 10 seconds to connect to a database, Kubernetes will kill old working pods while routing live traffic to unready new pods, causing HTTP 502/504 errors!

---

## 4. Services, ClusterIP, and Service Discovery

Because Pod IPs change whenever a Pod restarts or migrates between EC2 nodes, other services inside the cluster cannot use Pod IPs directly.

A **Service** (`kind: Service`) provides:
1. **A Single Virtual IP (`ClusterIP`)**: A stable internal IP assigned from the cluster's service CIDR (e.g. `172.20.0.8`). This IP never changes for the lifetime of the Service.
2. **A Stable DNS Record**: CoreDNS automatically registers `<service-name>.<namespace>.svc.cluster.local`.
3. **L4 Load Balancing**: `kube-proxy` configures Linux `iptables` or `ipvs` rules on every worker node so that packets sent to the `ClusterIP` are automatically distributed across the healthy backend Pod IPs.

### Endpoints and EndpointSlices

A Service does not route packets directly; it relies on an **EndpointSlice** object that Kubernetes creates automatically. 

When a Pod's labels match the Service's `selector` AND the Pod is reporting `Ready: True`, the controller adds the Pod's VPC IP to the Service's `EndpointSlice`. If a Pod crashes or fails its readiness probe, its IP is immediately removed.

---

## 5. Labels and Selectors: The Glue

Kubernetes does not use hardcoded object links. Instead, relationships are established dynamically via **Labels and Selectors**:

```yaml
# In Deployment
apiVersion: apps/v1
kind: Deployment
metadata:
  name: web-app
spec:
  replicas: 2
  selector:
    matchLabels:
      app.kubernetes.io/name: web-app     # <-- Deployment selector
  template:
    metadata:
      labels:
        app.kubernetes.io/name: web-app   # <-- Must match the Deployment selector
    spec:
      containers:
        - name: web
          image: public.ecr.aws/docker/library/python:3.13-alpine
---
# In Service
apiVersion: v1
kind: Service
metadata:
  name: web-service
spec:
  type: ClusterIP
  selector:
    app.kubernetes.io/name: web-app       # <-- Matches Pod label, NOT Deployment name!
  ports:
    - port: 80           # Port the Service exposes inside the cluster
      targetPort: 8080   # Port the container process is actually listening on
```

> [!WARNING]
> **The #1 most common Service misconfiguration is a selector mismatch.** If your Service selector specifies `app: web` but your Pod template specifies `app: web-app`, the Service will be created without errors, but its `EndpointSlice` will be completely empty. Requests to the Service will instantly fail with `Connection refused`.

---

## 6. How to Troubleshoot Failed Deployments

When a deployment fails, follow this systematic four-step diagnostic flow:

```text
1. kubectl get pods
   ├── Status: Pending?               ──► Step 2: kubectl describe pod (check Events: CPU, memory, taints, IP exhaustion)
   ├── Status: CrashLoopBackOff?      ──► Step 3: kubectl logs <pod> --previous (check application exit code & crash log)
   ├── Status: ImagePullBackOff?      ──► Step 2: kubectl describe pod (check registry URL, credentials, image tag)
   └── Status: Running (0/1 Ready)?   ──► Step 2: kubectl describe pod (check readiness probe failure messages)
```

| Symptom | Primary Cause | Diagnostic Command |
|---|---|---|
| **`Pending`** | No node has enough CPU/memory requests free, node affinity/taints mismatch, or VPC subnet has run out of Pod IPs. | `kubectl describe pod <name>` (inspect `Events:`) |
| **`CrashLoopBackOff`** | Application process exited with non-zero exit code, unhandled exception, missing config/secret, or failed liveness probe. | `kubectl logs <name> --previous` |
| **`ImagePullBackOff`** | Typo in image name or tag, private ECR repository lacks pull permissions, or node NAT gateway route is missing. | `kubectl describe pod <name>` |
| **`Running` but `0/1 Ready`** | Application is running, but the configured `readinessProbe` HTTP GET or TCP check is failing or returning non-2xx status. | `kubectl describe pod <name>` (look for `Unhealthy: Readiness probe failed`) |
| **Service returns Connection Refused** | Service `selector` does not match Pod `labels`, or `targetPort` does not match the port the container is listening on. | `kubectl get endpoints <service-name>` |

---

## 7. Practical Exercise: Building, Updating, and Diagnosing Workloads

You can execute this exercise on any Kubernetes cluster (an EKS cluster, kind, or minikube).

### Step 1: Deploy a Declarative Application

Create a file named `workload.yaml`:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: atlas-demo
  namespace: default
spec:
  replicas: 2
  selector:
    matchLabels:
      app: atlas-demo
  template:
    metadata:
      labels:
        app: atlas-demo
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
                      self.send_response(200)
                      self.send_header('Content-Type', 'text/plain')
                      self.end_headers()
                      self.wfile.write(b"Hello from Atlas Workload v1\n")
              http.server.ThreadingHTTPServer(('', 8080), H).serve_forever()
          ports:
            - containerPort: 8080
          readinessProbe:
            httpGet:
              path: /
              port: 8080
            initialDelaySeconds: 2
            periodSeconds: 3
---
apiVersion: v1
kind: Service
metadata:
  name: atlas-service
  namespace: default
spec:
  type: ClusterIP
  selector:
    app: atlas-demo
  ports:
    - name: http
      port: 80
      targetPort: 8080
```

Apply the manifest:

```bash
kubectl apply -f workload.yaml
```

### Step 2: Inspect Pods and the ReplicaSet

Verify that the Deployment created a ReplicaSet, and the ReplicaSet created two Pods:

```bash
kubectl get deployment atlas-demo
kubectl get replicaset -l app=atlas-demo
kubectl get pods -l app=atlas-demo -o wide
```

Notice that each Pod has a unique name (with the ReplicaSet hash suffix, e.g. `atlas-demo-7bf4869c6-x8z2p`), a running status, and its own unique Pod IP.

### Step 3: Test Service Discovery and Load Balancing

Run a temporary test client pod to query the Service by its DNS name:

```bash
kubectl run test-client --image=public.ecr.aws/docker/library/busybox:stable --rm -it --restart=Never -- \
  wget -q -O - http://atlas-service/
```

Output:
```text
Hello from Atlas Workload v1
pod "test-client" deleted
```

Check the active endpoints:

```bash
kubectl get endpoints atlas-service
```

Notice that `ENDPOINTS` lists the exact two private IPs of the pods you inspected in Step 2.

### Step 4: Scale the Deployment

Update the replica count declaratively:

```bash
kubectl scale deployment atlas-demo --replicas=4
kubectl rollout status deployment atlas-demo
kubectl get endpoints atlas-service
```

The Service endpoint list immediately expands to reflect all four healthy Pod IPs.

### Step 5: Perform a Rolling Update

Update the container command in `workload.yaml` to return `v2`, or update an environment variable:

```bash
kubectl set env deployment/atlas-demo RELEASE_VERSION=v2
kubectl rollout status deployment atlas-demo
```

Watch the ReplicaSets:

```bash
kubectl get replicasets -l app=atlas-demo
```

You will see two ReplicaSets: the old one scaled down to `0`, and the new one scaled up to `4`.

### Step 6: Simulate a Broken Deployment and Rollback

Introduce a broken configuration (e.g. an image that does not exist):

```bash
kubectl set image deployment/atlas-demo web=public.ecr.aws/docker/library/python:does-not-exist
```

Observe what happens:

```bash
kubectl get pods -l app=atlas-demo
```

One new Pod is created in `ImagePullBackOff` or `ErrImagePull`. Because the new Pod fails to become `Ready`, Kubernetes halts the rollout! The 4 existing healthy pods continue serving traffic.

View rollout history:

```bash
kubectl rollout history deployment atlas-demo
```

Immediately roll back to the previous healthy revision:

```bash
kubectl rollout undo deployment atlas-demo
kubectl rollout status deployment atlas-demo
```

The broken pod is terminated, and the deployment returns to healthy state.

### Step 7: Diagnose a Selector Mismatch

Deliberately break the Service's selector to observe how Kubernetes behaves:

```bash
kubectl patch service atlas-service -p '{"spec":{"selector":{"app":"wrong-label"}}}'
```

Now check the endpoints:

```bash
kubectl get endpoints atlas-service
```

Output:
```text
NAME            ENDPOINTS   AGE
atlas-service   <none>      5m
```

The Service exists, CoreDNS still returns its `ClusterIP`, but `ENDPOINTS` is `<none>`. Any request sent to `http://atlas-service/` will now hang or fail immediately.

Restore the correct selector:

```bash
kubectl patch service atlas-service -p '{"spec":{"selector":{"app":"atlas-demo"}}}'
kubectl get endpoints atlas-service
```

The endpoints are restored instantly.

### Step 8: Clean Up

```bash
kubectl delete -f workload.yaml
```

---

## Check Yourself

<details>
<summary>1. A developer deploys a new version of a web service. <code>kubectl get pods</code> shows 3 old pods Running and 1 new pod in <code>Running</code> status with <code>0/1 Ready</code>. Traffic is not reaching the new pod. Why?</summary>

The new pod is running its container, but its configured **readiness probe** has not yet succeeded. Kubernetes intentionally does not add the pod's IP to the Service's `EndpointSlice` until `readinessProbe` returns HTTP 200/success. This protects your users from receiving errors while an application warms up caches or establishes database connections.

</details>

<details>
<summary>2. Why does a Kubernetes Deployment use an intermediate ReplicaSet instead of directly managing Pods?</summary>

Deployments use ReplicaSets to support **declarative rolling updates and rollbacks**. Each ReplicaSet represents a specific revision (pod template hash) of the application. During an update, the Deployment controller incrementally scales up the new ReplicaSet while scaling down the old ReplicaSet. During a rollback (`kubectl rollout undo`), it simply reverses the replica counts between the two existing ReplicaSets without having to re-render templates.

</details>

<details>
<summary>3. Can a container in Pod A communicate with a container in Pod B using <code>localhost</code>?</summary>

**No.** `localhost` communication is only possible between containers located inside the **same** Pod, because containers in the same Pod share a single network namespace. Communication between different Pods must use the network: either through the other Pod's VPC IP address, or through a Kubernetes `Service` DNS name.

</details>

---

## Related

- [Your first deployment on EKS Auto Mode](/eks/auto-mode-first-deployment/): launch an EKS cluster and observe automatic node provisioning.
- [EKS networking: VPC CNI and Pod IP allocation](/eks/networking-vpc-cni/): understand how Pods receive actual IP addresses from your AWS VPC.
- [EKS load balancing: Services, Ingress, ALB and NLB](/eks/load-balancing/): expose your Services outside the cluster using Application and Network Load Balancers.
- [Moving to Auto Mode: three NodePools that never get a node](/incidents/auto-mode-no-nodes/): diagnose what happens when workload scheduling requirements conflict with cluster configuration.
