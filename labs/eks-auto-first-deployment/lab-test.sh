#!/usr/bin/env bash
# Maintainer script: runs the whole lab non-interactively, including cleanup, so the lab can be
# re-verified in AWS. Mirrors the commands on the lab page. Takes about 30 minutes.
set -euo pipefail
cd "$(dirname "$0")"
export AWS_REGION=${AWS_REGION:-eu-west-2}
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
aws cloudformation deploy --stack-name atlas-lab-eks --template-file stack.yaml --capabilities CAPABILITY_IAM \
  --tags project=container-atlas lab=eks-auto-first-deployment >/dev/null
aws eks update-kubeconfig --name atlas-lab-eks >/dev/null
el "nodes before deploying anything: $(kubectl get nodes --no-headers 2>/dev/null | wc -l)"

el "step 2: deploy version 1"
kubectl apply -f k8s/hello.yaml >/dev/null
kubectl rollout status deploy/hello --timeout=10m >/dev/null
el "ready on: $(kubectl get nodes -L node.kubernetes.io/instance-type --no-headers | awk '{print $1, $6}' | tr '\n' ' ')"

el "step 3: expose it with an ALB"
kubectl apply -f k8s/ingress.yaml >/dev/null
until H=$(kubectl get ingress hello -o jsonpath='{.status.loadBalancer.ingress[0].hostname}') && [ -n "$H" ]; do sleep 5; done
until [ "$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 --doh-url https://1.1.1.1/dns-query "http://$H/" || true)" = 200 ]; do sleep 10; done
el "HTTP 200 from $H"

el "step 4: roll out version 2 without a preStop hook: $(probe_rollout "$V2")"
kubectl patch deploy hello --type=json \
  -p '[{"op":"add","path":"/spec/template/spec/containers/0/lifecycle","value":{"preStop":{"sleep":{"seconds":15}}}}]' >/dev/null
kubectl rollout status deploy/hello --timeout=5m >/dev/null; sleep 30
el "step 5: roll back to version 1 with a preStop hook: $(probe_rollout "$V1")"
el "step 6: cleanup (runs from the EXIT trap)"
