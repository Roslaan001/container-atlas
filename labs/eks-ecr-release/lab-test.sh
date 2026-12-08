#!/usr/bin/env bash
# Maintainer run: builds two immutable ECR releases, deploys by digest, verifies the
# response and rollback, then removes the namespace and repository.
set -euo pipefail
cd "$(dirname "$0")"
export AWS_REGION=${AWS_REGION:-eu-west-2}
export AWS_DEFAULT_REGION=$AWS_REGION
RUNTIME=${CONTAINER_RUNTIME:-docker}
NAMESPACE=atlas-eks-ecr-release
REPOSITORY=atlas-lab-eks-ecr-release
KUBECONFIG=$(mktemp)
export KUBECONFIG
trap 'rm -f "$KUBECONFIG"' EXIT
cleanup() {
  ./cleanup.sh
  ./verify-cleanup.sh
  rm -f "$KUBECONFIG"
}
for command in aws kubectl "$RUNTIME"; do
  command -v "$command" >/dev/null || { echo "Required command not found: $command" >&2; exit 1; }
done

ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
CLUSTER=$(aws eks describe-cluster --name atlas-lab-eks --query 'cluster.status' --output text)
[[ "$CLUSTER" == ACTIVE ]] || { echo "atlas-lab-eks is not ACTIVE in $AWS_REGION" >&2; exit 1; }
aws eks update-kubeconfig --region "$AWS_REGION" --name atlas-lab-eks --alias atlas-lab-eks >/dev/null
kubectl get namespace default >/dev/null
if kubectl get namespace "$NAMESPACE" >/dev/null 2>&1; then
  echo "Namespace $NAMESPACE already exists. Inspect it before running this test." >&2
  exit 1
fi
if aws ecr describe-repositories --repository-names "$REPOSITORY" >/dev/null 2>&1; then
  echo "Repository $REPOSITORY already exists. Inspect it before running this test." >&2
  exit 1
fi

./setup.sh
trap cleanup EXIT
source ./setup.sh --environment
aws ecr get-login-password --region "$AWS_REGION" |
  "$RUNTIME" login --username AWS --password-stdin "$ECR_REGISTRY"

for version in v1 v2; do
  tag=${version/v/release-}
  "$RUNTIME" build --platform linux/amd64 -t "$ECR_REPOSITORY:$tag" -f "app/$version/Dockerfile" "app/$version"
  "$RUNTIME" push "$ECR_REPOSITORY:$tag"
done
V1_DIGEST=$(aws ecr describe-images --repository-name "$REPOSITORY" --image-ids imageTag=release-1 --query 'imageDetails[0].imageDigest' --output text)
V2_DIGEST=$(aws ecr describe-images --repository-name "$REPOSITORY" --image-ids imageTag=release-2 --query 'imageDetails[0].imageDigest' --output text)
V1_IMAGE="$ECR_REPOSITORY@$V1_DIGEST"
V2_IMAGE="$ECR_REPOSITORY@$V2_DIGEST"

kubectl get nodes -o wide
kubectl create namespace "$NAMESPACE"
kubectl apply -f - <<EOF
apiVersion: apps/v1
kind: Deployment
metadata:
  name: hello
  namespace: $NAMESPACE
spec:
  replicas: 2
  strategy:
    type: RollingUpdate
    rollingUpdate: { maxUnavailable: 0, maxSurge: 1 }
  selector:
    matchLabels: { app: hello }
  template:
    metadata:
      labels: { app: hello }
    spec:
      containers:
        - name: web
          image: $V1_IMAGE
          ports: [{ name: http, containerPort: 80 }]
          resources:
            requests: { cpu: 50m, memory: 32Mi }
            limits: { memory: 64Mi }
          readinessProbe:
            httpGet: { path: /, port: http }
            periodSeconds: 3
            timeoutSeconds: 2
EOF
kubectl rollout status deployment/hello --namespace "$NAMESPACE" --timeout=5m
kubectl expose deployment hello --namespace "$NAMESPACE" --port=80 --target-port=80
verify_version() {
  local expected=$1 output
  kubectl delete pod release-check --namespace "$NAMESPACE" --ignore-not-found=true --wait=true >/dev/null
  kubectl run release-check --namespace "$NAMESPACE" \
    --image=public.ecr.aws/docker/library/busybox:1.36.1 --restart=Never \
    --command -- sh -c "wget -qO- http://hello.$NAMESPACE.svc.cluster.local/" >/dev/null
  kubectl wait --namespace "$NAMESPACE" --for=jsonpath='{.status.phase}'=Succeeded \
    pod/release-check --timeout=3m
  output=$(kubectl logs --namespace "$NAMESPACE" pod/release-check)
  printf '%s\n' "$output"
  grep -Fq "$expected" <<<"$output"
  kubectl delete pod release-check --namespace "$NAMESPACE" --wait=true >/dev/null
}
verify_version 'Container Atlas EKS release 1'

kubectl set image deployment/hello --namespace "$NAMESPACE" web="$V2_IMAGE"
kubectl rollout status deployment/hello --namespace "$NAMESPACE" --timeout=5m
verify_version 'Container Atlas EKS release 2'

kubectl rollout undo deployment/hello --namespace "$NAMESPACE"
kubectl rollout status deployment/hello --namespace "$NAMESPACE" --timeout=5m
verify_version 'Container Atlas EKS release 1'
echo "ECR digest deployment, release 2 rollout, release 1 rollback, and HTTP responses verified in account $ACCOUNT_ID."
