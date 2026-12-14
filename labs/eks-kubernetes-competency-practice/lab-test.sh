#!/usr/bin/env bash
# Maintainer verification against a dedicated EKS Auto Mode cluster. Creates a 1 GiB EBS volume.
set -euo pipefail
cd "$(dirname "$0")"
cleanup_and_verify() {
  ./cleanup.sh
  ./verify-cleanup.sh
}
trap cleanup_and_verify EXIT
kubectl config current-context
kubectl create namespace atlas-k8s-practice --dry-run=client -o yaml | kubectl apply -f -
kubectl apply -f storage-class.yaml
kubectl apply -f application.yaml
kubectl rollout status deployment/web -n atlas-k8s-practice --timeout=10m
kubectl wait pvc/practice-data -n atlas-k8s-practice --for=jsonpath='{.status.phase}'=Bound --timeout=10m
test "$(kubectl get pods -n atlas-k8s-practice -l app=web --no-headers | wc -l | tr -d ' ')" = 2
kubectl scale deployment/web -n atlas-k8s-practice --replicas=3 >/dev/null
kubectl rollout status deployment/web -n atlas-k8s-practice --timeout=10m >/dev/null
kubectl scale deployment/web -n atlas-k8s-practice --replicas=2 >/dev/null
kubectl rollout status deployment/web -n atlas-k8s-practice --timeout=10m >/dev/null
test "$(kubectl auth can-i list pods -n atlas-k8s-practice --as=system:serviceaccount:atlas-k8s-practice:reader)" = yes
test "$(kubectl auth can-i get secrets -n atlas-k8s-practice --as=system:serviceaccount:atlas-k8s-practice:reader)" = no
response=$(kubectl run probe -n atlas-k8s-practice --rm -i --restart=Never --image=public.ecr.aws/docker/library/busybox:1.36 -- wget -qO- http://web)
[[ "$response" == *'Container Atlas Kubernetes practice is running.'* ]]
writer=$(kubectl get pods -n atlas-k8s-practice -l app=web -o jsonpath='{.items[0].metadata.name}')
kubectl exec -n atlas-k8s-practice "$writer" -- sh -c 'id; ls -ldn /data'
kubectl exec -n atlas-k8s-practice "$writer" -- sh -c 'echo atlas-volume-persisted > /data/marker'
kubectl delete pods -n atlas-k8s-practice -l app=web --wait=true
kubectl rollout status deployment/web -n atlas-k8s-practice --timeout=10m
reader=$(kubectl get pods -n atlas-k8s-practice -l app=web -o jsonpath='{.items[0].metadata.name}')
kubectl exec -n atlas-k8s-practice "$reader" -- grep -q atlas-volume-persisted /data/marker
kubectl apply -f scheduling-trap.yaml
kubectl wait pod/scheduling-trap -n atlas-k8s-practice --for=jsonpath='{.status.phase}'=Pending --timeout=2m
kubectl describe pod scheduling-trap -n atlas-k8s-practice | grep -E 'didn.t match Pod.s node affinity/selector|Unschedulable'
kubectl delete pod/scheduling-trap -n atlas-k8s-practice --wait=true
echo 'Workload, replica scaling, service, PVC persistence, scoped RBAC, security context, and scheduling evidence verified.'
