#!/usr/bin/env bash
set -euo pipefail
for attempt in $(seq 1 60); do
  namespace=$(kubectl get namespace atlas-k8s-practice --no-headers 2>/dev/null || true)
  storageclass=$(kubectl get storageclass atlas-auto-gp3 --no-headers 2>/dev/null || true)
  volumes=$(kubectl get pv -o custom-columns=NAME:.metadata.name,NAMESPACE:.spec.claimRef.namespace --no-headers 2>/dev/null | awk '$2 == "atlas-k8s-practice" {print $1}')
  if [[ -z "$namespace" && -z "$storageclass" && -z "$volumes" ]]; then
    echo 'Practice namespace, StorageClass, and EBS volume are removed.'
    exit 0
  fi
  sleep 5
done
echo 'Practice resources still exist after five minutes.' >&2
kubectl get namespace atlas-k8s-practice storageclass atlas-auto-gp3 2>/dev/null || true
kubectl get pv -o wide
exit 1
