#!/usr/bin/env bash
set -euo pipefail

CLUSTER_NAME="atlas-image-admission"
CONTEXT="kind-atlas-image-admission"
NODE_IMAGE="kindest/node:v1.37.0@sha256:a1ed56cfb0e7b93589bdf97c8cd566405a265939e3620fc4f5de89adff580ae5"
KYVERNO_VERSION="v1.20.0"
KYVERNO_SHA256="a93cbe980ce77142f6a5b2c0fdee72a2aaa7b1d0434116d2adbed1909dc9483e"
KYVERNO_URL="https://github.com/kyverno/kyverno/releases/download/${KYVERNO_VERSION}/install.yaml"

for command in kind kubectl curl sha256sum; do
	if ! command -v "$command" >/dev/null 2>&1; then
		printf 'Required command not found: %s\n' "$command" >&2
		exit 1
	fi
done

if kind get clusters | grep -Fxq "$CLUSTER_NAME"; then
	printf 'Refusing to reuse existing kind cluster %s; inspect it and clean it up explicitly first.\n' "$CLUSTER_NAME" >&2
	exit 1
fi

tmp_manifest="$(mktemp)"
cleanup_tmp() { rm -f "$tmp_manifest"; }
trap cleanup_tmp EXIT

kind create cluster --name "$CLUSTER_NAME" --image "$NODE_IMAGE" --wait 180s

curl --fail --silent --show-error --location "$KYVERNO_URL" --output "$tmp_manifest"
printf '%s  %s\n' "$KYVERNO_SHA256" "$tmp_manifest" | sha256sum --check --status || {
	printf 'Kyverno manifest checksum did not match the pinned release.\n' >&2
	exit 1
}

kubectl --context "$CONTEXT" apply --server-side -f "$tmp_manifest"
kubectl --context "$CONTEXT" wait --for=condition=Available deployment/kyverno-admission-controller -n kyverno --timeout=10m

printf '\nCluster ready. Context: %s\n' "$CONTEXT"
printf 'Complete admission-policy.template.yaml as admission-policy.yaml before running verify-admission.sh.\n'
