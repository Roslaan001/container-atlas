#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
PROJECT=${PROJECT:-atlas-rosa-first-app}

if ERROR=$(oc get project "$PROJECT" 2>&1); then
  echo "ERROR: project $PROJECT still exists" >&2
  exit 1
elif [[ "$ERROR" != *"NotFound"* && "$ERROR" != *"not found"* ]]; then
  echo "$ERROR" >&2
  exit 1
fi
echo "ok: project $PROJECT is absent"
