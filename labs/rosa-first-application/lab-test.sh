#!/usr/bin/env bash
# Deploys a sample workload to an existing ROSA cluster and removes its project.
set -euo pipefail
cd "$(dirname "$0")"
PROJECT=${PROJECT:-atlas-rosa-first-app}

if ! oc whoami >/dev/null 2>&1; then
  echo "ERROR: oc is not logged in to a cluster" >&2
  exit 1
fi
if ! oc get --raw /apis/route.openshift.io/v1 >/dev/null 2>&1; then
  echo "ERROR: the current cluster does not expose the OpenShift Route API; select the intended ROSA context" >&2
  exit 1
fi
if oc get project "$PROJECT" >/dev/null 2>&1; then
  echo "ERROR: project $PROJECT already exists; choose another PROJECT value" >&2
  exit 1
fi

cleanup_on_exit() {
  ./cleanup.sh || echo "cleanup failed; run ./cleanup.sh manually" >&2
}
trap cleanup_on_exit EXIT

oc new-project "$PROJECT"
oc -n "$PROJECT" apply -f workload.yaml
oc -n "$PROJECT" rollout status deployment/hello-openshift --timeout=180s
HOST=$(oc -n "$PROJECT" get route hello-openshift -o jsonpath='{.spec.host}')
if [[ -z "$HOST" ]]; then
  echo "ERROR: route has no assigned host" >&2
  exit 1
fi
BODY=$(mktemp)
trap 'rm -f "$BODY"; cleanup_on_exit' EXIT
HTTP_CODE=000
for ATTEMPT in $(seq 1 20); do
  HTTP_CODE=$(curl --silent --max-time 10 -o "$BODY" -w '%{http_code}' "http://$HOST/" || true)
  if [[ "$HTTP_CODE" = 200 ]]; then
    break
  fi
  echo "Route returned HTTP $HTTP_CODE (attempt $ATTEMPT/20); waiting for ingress readiness..." >&2
  sleep 2
done
if [[ "$HTTP_CODE" != 200 ]]; then
  echo "ERROR: route did not return HTTP 200 after 20 attempts" >&2
  cat "$BODY" >&2
  exit 1
fi
cat "$BODY"
echo "ok: sample application responded at http://$HOST/"

rm -f "$BODY"
./cleanup.sh
trap - EXIT
./verify-cleanup.sh
