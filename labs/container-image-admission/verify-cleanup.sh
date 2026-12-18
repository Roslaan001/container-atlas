#!/usr/bin/env bash
set -euo pipefail

CLUSTER_NAME="atlas-image-admission"
CONTEXT="kind-atlas-image-admission"

if kind get clusters | grep -Fxq "$CLUSTER_NAME"; then
	printf 'Cluster %s still exists.\n' "$CLUSTER_NAME" >&2
	exit 1
fi
if kubectl config get-contexts -o name | grep -Fxq "$CONTEXT"; then
	printf 'Kubernetes context %s still exists.\n' "$CONTEXT" >&2
	exit 1
fi

printf 'Verified: kind cluster %s and context %s are removed. Cached images are unchanged.\n' "$CLUSTER_NAME" "$CONTEXT"
