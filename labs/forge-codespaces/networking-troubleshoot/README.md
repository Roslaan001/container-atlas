# Forge network failure investigation

Diagnose one failure at a time in a disposable local Kubernetes cluster. The scenario intentionally separates DNS, Service endpoint selection, node routing, and NetworkPolicy enforcement so each failure has distinct evidence.

## Prerequisites and safety

- Minikube with the Docker or Podman driver, kubectl, and permission to create a local cluster.
- A Minikube profile named `atlas-networking-lab` started with Calico: `minikube -p atlas-networking-lab start --driver=docker --cni=calico --cpus=2 --memory=4096` (use `--driver=podman` if Docker is unavailable and the Minikube Podman driver is configured).
- A network connection to pull the pinned nginx image and BusyBox 1.36 from Amazon ECR Public.

The node-route exercise changes only a dedicated Minikube node's separate policy-routing table and rule. Never run it against EKS, a shared cluster, or any context other than `atlas-networking-lab`. The NetworkPolicy test is meaningful only when Calico is installed and healthy; a Kubernetes API accepting a NetworkPolicy does not prove enforcement.

### Linux host inotify limit

Minikube can fail before the exercise starts if the Linux host has exhausted its inotify instance allowance. An error such as `fsnotify watcher init: too many open files` from kube-proxy, together with Calico pods that never become ready, can indicate a host limit rather than a broken lab. Check the current allowance and open-file limit:

```sh
sysctl fs.inotify.max_user_instances fs.inotify.max_user_watches
ulimit -n
```

If the instance limit is 128 and already exhausted, close unused watcher-heavy applications or ask the host administrator to raise `fs.inotify.max_user_instances` (for example, to 1024) and retry. On a personal Linux machine, an administrator can apply a temporary change with `sudo sysctl -w fs.inotify.max_user_instances=1024`; persist it only if that setting is appropriate for the machine. Do not change the limit to mask a different `ulimit -n` or system resource problem. GitHub Codespaces avoids dependence on the learner's workstation kernel settings.

## Start and verify the baseline

Confirm the dedicated context before creating resources:

```sh
kubectl config use-context atlas-networking-lab
test "$(kubectl config current-context)" = atlas-networking-lab
kubectl get nodes
kubectl wait -n kube-system --for=condition=Ready pod -l k8s-app=calico-node --timeout=180s
kubectl get pods -n kube-system -l k8s-app=calico-node
```

Apply the workload and wait for the web Pod and client to become ready:

```sh
kubectl apply -f labs/forge-codespaces/networking-troubleshoot/base.yaml
kubectl rollout status deployment/web -n forge-network-lab --timeout=120s
kubectl wait -n forge-network-lab --for=condition=Ready pod/client --timeout=120s
kubectl exec -n forge-network-lab client -- nslookup web.forge-network-lab.svc.cluster.local
kubectl exec -n forge-network-lab client -- wget -qO- -T 5 http://web
```

Record the Service ClusterIP, ready EndpointSlice address, and web Pod IP before starting each fault. The request should return the nginx welcome page.

## Challenge A: DNS failure

Situation: a new diagnostic client cannot resolve `web`, but the backend appears healthy. Gather the client resolver configuration, test DNS, and try the Service IP directly. State whether the failure is DNS or Service forwarding.

Inject the fault by creating a client Pod whose DNS server is a reserved documentation address:

```sh
kubectl apply -f labs/forge-codespaces/networking-troubleshoot/broken-dns-client.yaml
kubectl wait -n forge-network-lab --for=condition=Ready pod/client-broken-dns --timeout=120s
kubectl exec -n forge-network-lab client-broken-dns -- cat /etc/resolv.conf
kubectl exec -n forge-network-lab client-broken-dns -- timeout 5 nslookup web.forge-network-lab.svc.cluster.local
SERVICE_IP=$(kubectl get service web -n forge-network-lab -o jsonpath='{.spec.clusterIP}')
kubectl exec -n forge-network-lab client-broken-dns -- wget -qO- -T 5 "http://${SERVICE_IP}/"
```

Recovery: delete only `client-broken-dns`, use the normal `client`, and confirm its lookup and request succeed:

```sh
kubectl delete pod client-broken-dns -n forge-network-lab
kubectl exec -n forge-network-lab client -- nslookup web.forge-network-lab.svc.cluster.local
kubectl exec -n forge-network-lab client -- wget -qO- -T 5 http://web
```

## Challenge B: Service with no endpoints

Situation: DNS still resolves `web`, but requests fail. Determine whether the Service currently has eligible backends and compare its selector with Pod labels.

Inject the fault and collect the evidence:

```sh
kubectl apply -f labs/forge-codespaces/networking-troubleshoot/broken-selector.yaml
kubectl get service web -n forge-network-lab -o yaml
kubectl get endpointslice -n forge-network-lab -l kubernetes.io/service-name=web -o wide
kubectl get pods -n forge-network-lab --show-labels
kubectl exec -n forge-network-lab client -- nslookup web.forge-network-lab.svc.cluster.local
kubectl exec -n forge-network-lab client -- wget -qO- -T 3 http://web
```

Recovery: restore the selector to `app: web`, then verify the EndpointSlice has a ready address and the HTTP request succeeds:

```sh
kubectl patch service web -n forge-network-lab --type=merge -p '{"spec":{"selector":{"app":"web"}}}'
kubectl get endpointslice -n forge-network-lab -l kubernetes.io/service-name=web -o wide
kubectl exec -n forge-network-lab client -- wget -qO- -T 5 http://web
```

## Challenge C: Node route failure

Situation: DNS and the ready EndpointSlice look correct, but the HTTP request times out. Find the node hosting the web Pod and inspect its policy rules and routes before changing anything.

Capture the target addresses and confirm the current context again:

```sh
test "$(kubectl config current-context)" = atlas-networking-lab
WEB_IP=$(kubectl get pod -n forge-network-lab -l app=web -o jsonpath='{.items[0].status.podIP}')
CLIENT_IP=$(kubectl get pod -n forge-network-lab client -o jsonpath='{.status.podIP}')
kubectl get pod -n forge-network-lab -o wide
minikube -p atlas-networking-lab ssh -- "ip rule show; ip route get ${WEB_IP}; ip route show table 110"
```

Inject a narrow blackhole using a dedicated routing table and a policy rule scoped to traffic from `client` to `web`. This leaves the node's existing routes untouched and keeps kubelet's readiness probe healthy so the EndpointSlice stays ready:

```sh
minikube -p atlas-networking-lab ssh -- "sudo ip route add blackhole ${WEB_IP}/32 table 110"
minikube -p atlas-networking-lab ssh -- "sudo ip rule add priority 1200 from ${CLIENT_IP}/32 to ${WEB_IP}/32 lookup 110"
kubectl exec -n forge-network-lab client -- wget -qO- -T 3 http://web
minikube -p atlas-networking-lab ssh -- "ip rule show; ip route show table 110"
```

Recovery: remove the matching rule and the temporary table route, then confirm Service traffic recovers. Keep `CLIENT_IP` and `WEB_IP` in the same shell until recovery is complete.

```sh
minikube -p atlas-networking-lab ssh -- "sudo ip rule del priority 1200 from ${CLIENT_IP}/32 to ${WEB_IP}/32 lookup 110"
minikube -p atlas-networking-lab ssh -- "sudo ip route del blackhole ${WEB_IP}/32 table 110"
kubectl exec -n forge-network-lab client -- wget -qO- -T 5 http://web
```

## Challenge D: NetworkPolicy denies ingress

Situation: DNS resolves and the Service has a ready backend, but the client cannot connect. Inspect policies selecting the destination Pod and verify that this cluster has an enforcing CNI.

Inject the fault:

```sh
kubectl apply -f labs/forge-codespaces/networking-troubleshoot/deny-web-ingress.yaml
kubectl get networkpolicy -n forge-network-lab
kubectl get endpointslice -n forge-network-lab -l kubernetes.io/service-name=web -o wide
kubectl exec -n forge-network-lab client -- wget -qO- -T 3 http://web
```

The policy selects `app=web` and allows no ingress. Recovery: remove the policy and verify that the same request succeeds. Explain why this result cannot be assumed on a CNI that does not enforce NetworkPolicy.

```sh
kubectl delete networkpolicy deny-web-ingress -n forge-network-lab
kubectl exec -n forge-network-lab client -- wget -qO- -T 5 http://web
```

## Acceptance and cleanup

For each failure, record the symptom, evidence that isolates the layer, root cause, repair, and recovery check. The exercise is complete when DNS resolves from the normal client, the Service has a ready EndpointSlice address, no NetworkPolicy blocks ingress, the temporary route rule and table entry are absent, and the HTTP request returns the nginx page.

Clean up the namespace and the dedicated Minikube profile:

```sh
test "$(kubectl config current-context)" = atlas-networking-lab
kubectl delete namespace forge-network-lab --wait=true
minikube -p atlas-networking-lab delete
```

Do not delete another Minikube profile or switch contexts as part of cleanup.
