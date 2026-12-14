#!/usr/bin/env bash
set -euo pipefail

oc delete application atlas-openshift-gitops -n openshift-gitops --ignore-not-found --wait=true --timeout=180s || true

for project in atlas-gitops-lab atlas-pipelines-lab atlas-canary-lab atlas-storage-lab; do
  if ERROR=$(oc get project "$project" 2>&1); then
    oc delete project "$project" --wait=true --timeout=180s
  elif [[ "$ERROR" != *"NotFound"* && "$ERROR" != *"not found"* ]]; then
    echo "$ERROR" >&2
    exit 1
  fi
done
