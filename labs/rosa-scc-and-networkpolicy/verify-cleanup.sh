#!/usr/bin/env bash
set -euo pipefail

for project in atlas-scc-lab atlas-netpol-lab; do
  if ERROR=$(oc get project "$project" 2>&1); then
    echo "ERROR: project $project still exists" >&2
    exit 1
  elif [[ "$ERROR" != *"NotFound"* && "$ERROR" != *"not found"* ]]; then
    echo "$ERROR" >&2
    exit 1
  fi
done
echo "ok: projects atlas-scc-lab and atlas-netpol-lab are absent"
