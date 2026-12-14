#!/usr/bin/env bash
set -euo pipefail

if ERROR=$(oc get application atlas-openshift-gitops -n openshift-gitops 2>&1); then
  echo "ERROR: Application atlas-openshift-gitops still exists in openshift-gitops" >&2
  exit 1
elif [[ "$ERROR" != *"NotFound"* && "$ERROR" != *"not found"* && "$ERROR" != *"the server doesn't have a resource type"* ]]; then
  echo "$ERROR" >&2
  exit 1
fi

for project in atlas-gitops-lab atlas-pipelines-lab atlas-canary-lab atlas-storage-lab; do
  if ERROR=$(oc get project "$project" 2>&1); then
    echo "ERROR: project $project still exists" >&2
    exit 1
  elif [[ "$ERROR" != *"NotFound"* && "$ERROR" != *"not found"* ]]; then
    echo "$ERROR" >&2
    exit 1
  fi
done
echo "ok: GitOps application and lab projects are absent"
