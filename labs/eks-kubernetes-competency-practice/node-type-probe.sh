#!/usr/bin/env bash
# Runs a temporary HTTP workload on one selected classic-node type and removes its namespace.
set -euo pipefail

usage() {
  echo "Usage: $0 managed <nodegroup-name> | self-managed" >&2
  exit 2
}

[[ $# -ge 1 && $# -le 2 ]] || usage
mode=$1
case "$mode" in
  managed)
    [[ $# -eq 2 && "$2" =~ ^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$ ]] || usage
    selector_key='eks.amazonaws.com/nodegroup'
    selector_value=$2
    ;;
  self-managed)
    [[ $# -eq 1 ]] || usage
    selector_key='container-atlas/type'
    selector_value='self-managed'
    ;;
  *) usage ;;
esac

namespace=atlas-node-type-comparison
if kubectl get namespace "$namespace" >/dev/null 2>&1; then
  echo "Namespace $namespace already exists; inspect it before continuing." >&2
  exit 1
fi

kubectl config current-context
kubectl create namespace "$namespace"
cleanup() {
  kubectl delete namespace "$namespace" --ignore-not-found --wait=true --timeout=2m || true
}
trap cleanup EXIT

overrides=$(printf '{"spec":{"nodeSelector":{"%s":"%s"}}}' "$selector_key" "$selector_value")
kubectl run node-type-probe --namespace "$namespace" \
  --image=public.ecr.aws/docker/library/nginx:1.27-alpine \
  --restart=Never --overrides="$overrides"
kubectl expose pod node-type-probe --namespace "$namespace" --port=80 --target-port=80 --name=node-type-probe
kubectl wait --for=condition=Ready pod/node-type-probe -n "$namespace" --timeout=5m
kubectl get pod node-type-probe -n "$namespace" -o wide
kubectl exec node-type-probe -n "$namespace" -- \
  wget -qO- "http://node-type-probe.${namespace}.svc.cluster.local"
echo 'Node scheduling, pod networking, ClusterIP routing, and service DNS verified.'
