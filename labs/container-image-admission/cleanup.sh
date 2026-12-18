#!/usr/bin/env bash
set -euo pipefail

CLUSTER_NAME="atlas-image-admission"
if ! command -v kind >/dev/null 2>&1; then
	printf 'kind is required to remove the named lab cluster.\n' >&2
	exit 1
fi

if ! kind get clusters | grep -Fxq "$CLUSTER_NAME"; then
	printf 'No kind cluster named %s exists.\n' "$CLUSTER_NAME"
	exit 0
fi

kind delete cluster --name "$CLUSTER_NAME"
