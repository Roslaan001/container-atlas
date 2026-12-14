#!/usr/bin/env bash
set -euo pipefail
kubectl delete namespace atlas-k8s-practice --ignore-not-found --wait=true --timeout=5m
kubectl delete storageclass atlas-auto-gp3 --ignore-not-found
echo 'Practice namespace and StorageClass removed. EKS cluster stack is not touched.'
