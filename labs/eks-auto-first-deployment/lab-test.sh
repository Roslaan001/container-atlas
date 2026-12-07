#!/usr/bin/env bash
# Maintainer script: runs the whole lab non-interactively, including cleanup, so the lab can be
# re-verified in AWS. Mirrors the commands on the lab page. Takes about 30 minutes.
set -euo pipefail
cd "$(dirname "$0")"
export AWS_REGION=${AWS_REGION:-eu-west-2}
export STACK_NAME=${STACK_NAME:-atlas-lab-eks}
export CLUSTER_NAME=${CLUSTER_NAME:-atlas-lab-eks}
export LAB_ID=${LAB_ID:-eks-auto-first-deployment}
KUBECONFIG=$(mktemp); export KUBECONFIG
V2=public.ecr.aws/nginx/nginx@sha256:991f8a1a4e934b6054dce54482f57b3b1e63f56b8471d5b808d927aaeed91d2e   # nginx 1.30.7
V1=public.ecr.aws/nginx/nginx@sha256:72c9b856fee09b02f9e5ee29ab2b55ae9a3c3b59cf094baef1d05f5914d8cb17   # nginx 1.29.8
trap './cleanup.sh; ./verify-cleanup.sh' EXIT
t0=$(date +%s); el() { echo "[$(( $(date +%s) - t0 ))s] $*"; }

probe_rollout() {  # probe_rollout <image>: change the image, probe the ALB until rollout + 90s, print counts
  local host ip s codes; host=$(kubectl get ingress hello -o jsonpath='{.status.loadBalancer.ingress[0].hostname}')
  ip=$(dig +short "$host" @1.1.1.1 | head -1); s=$(date +%s); codes=$(mktemp)
  kubectl set image deploy/hello nginx="$1" >/dev/null
  while true; do
    curl -s -o /dev/null -w '%{http_code}\n' --max-time 3 --resolve "$host:80:$ip" "http://$host/" >> "$codes" || true
    if [ $(( $(date +%s) - s )) -gt 90 ] && kubectl rollout status deploy/hello --timeout=1s >/dev/null 2>&1; then break; fi
    sleep 0.5
  done
  echo "$(grep -c '^200$' "$codes") ok, $(grep -vc '^200$' "$codes") failed"
}

el "step 1: create the cluster (about 11 minutes)"
aws cloudformation deploy --stack-name "$STACK_NAME" --template-file stack.yaml --capabilities CAPABILITY_IAM \
  --parameter-overrides "ClusterName=$CLUSTER_NAME" "LabId=$LAB_ID" \
  --tags project=container-atlas "lab=$LAB_ID" >/dev/null
aws eks update-kubeconfig --name "$CLUSTER_NAME" >/dev/null
el "nodes before deploying anything: $(kubectl get nodes --no-headers 2>/dev/null | wc -l)"

el "step 2: deploy version 1"
kubectl apply -f k8s/hello.yaml >/dev/null
kubectl rollout status deploy/hello --timeout=10m >/dev/null
el "ready on: $(kubectl get nodes -L node.kubernetes.io/instance-type --no-headers | awk '{print $1, $6}' | tr '\n' ' ')"

el "step 3: compare small and large pod requests"
kubectl apply -f k8s/sizing.yaml >/dev/null
kubectl rollout status deploy/sizing --timeout=10m >/dev/null
small_nodes=$(kubectl get pods -l app=sizing -o jsonpath='{range .items[*]}{.spec.nodeName}{"\n"}{end}' | sort -u | wc -l)
el "two small sizing pods are ready across $small_nodes node(s)"
kubectl set resources deployment/sizing --requests=cpu=1000m,memory=1Gi --limits=cpu=1500m,memory=1Gi >/dev/null
kubectl rollout status deploy/sizing --timeout=10m >/dev/null
large_pods=$(kubectl get pods -l app=sizing -o jsonpath='{range .items[*]}{.spec.nodeName}{" "}{.spec.containers[0].resources.requests.cpu}{" "}{.spec.containers[0].resources.requests.memory}{"\n"}{end}')
cpu_request=$(kubectl get deployment sizing -o jsonpath='{.spec.template.spec.containers[0].resources.requests.cpu}')
memory_request=$(kubectl get deployment sizing -o jsonpath='{.spec.template.spec.containers[0].resources.requests.memory}')
[ "$cpu_request" = 1000m ] || [ "$cpu_request" = 1 ]
[ "$memory_request" = 1Gi ]
el "large requests and their node placement: $(tr '\n' ';' <<< "$large_pods")"
kubectl get nodes -L node.kubernetes.io/instance-type --no-headers | awk '{print $1, $6}' | while read -r node type; do
  [ -n "$node" ] && kubectl describe node "$node" | sed -n '/Allocated resources:/,/Events:/p'
done
kubectl delete deployment/sizing --wait=true --timeout=5m >/dev/null

el "step 4: expose it with an ALB"
kubectl apply -f k8s/ingress.yaml >/dev/null
until H=$(kubectl get ingress hello -o jsonpath='{.status.loadBalancer.ingress[0].hostname}') && [ -n "$H" ]; do sleep 5; done
until [ "$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 --doh-url https://1.1.1.1/dns-query "http://$H/" || true)" = 200 ]; do sleep 10; done
el "HTTP 200 from $H"

el "step 5: roll out version 2 without a preStop hook: $(probe_rollout "$V2")"
kubectl patch deploy hello --type=json \
  -p '[{"op":"add","path":"/spec/template/spec/containers/0/lifecycle","value":{"preStop":{"sleep":{"seconds":15}}}}]' >/dev/null
kubectl rollout status deploy/hello --timeout=5m >/dev/null; sleep 30
el "step 6: roll back to version 1 with a preStop hook: $(probe_rollout "$V1")"
el "step 7: cleanup (runs from the EXIT trap)"
