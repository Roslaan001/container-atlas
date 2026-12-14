#!/usr/bin/env bash
set -euo pipefail

for project in atlas-scc-lab atlas-netpol-lab; do
  if ERROR=$(oc get project "$project" 2>&1); then
    oc delete project "$project" --wait=true --timeout=180s
  elif [[ "$ERROR" != *"NotFound"* && "$ERROR" != *"not found"* ]]; then
    echo "$ERROR" >&2
    exit 1
  fi
done
