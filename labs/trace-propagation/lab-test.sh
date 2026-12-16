#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
ENGINE="${CONTAINER_ENGINE:-finch}"
PROJECT="atlas-trace-test-$$"
BASE_URL="http://127.0.0.1:18080"
NORMAL_HEADERS="$(mktemp)"
SLOW_HEADERS="$(mktemp)"

case "$ENGINE" in
  finch|docker|podman) COMPOSE=("$ENGINE" compose) ;;
  *) echo "CONTAINER_ENGINE must be finch, docker, or podman" >&2; exit 2 ;;
esac

compose() {
  "${COMPOSE[@]}" --project-name "$PROJECT" --file "$SCRIPT_DIR/compose.yaml" "$@"
}

cleanup() {
  local status=$?
  trap - EXIT
  if ! compose down --remove-orphans; then
    status=1
  fi
  local remaining
  remaining="$(compose ps --all --quiet 2>/dev/null || true)"
  if [[ -n "$remaining" ]]; then
    echo "Compose project $PROJECT still has containers: $remaining" >&2
    status=1
  fi
  rm -f "$NORMAL_HEADERS" "$SLOW_HEADERS"
  return "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

compose up --build --detach

ready=0
for ((attempt = 1; attempt <= 45; attempt += 1)); do
  if curl --silent --fail "$BASE_URL/health" >/dev/null; then
    ready=1
    break
  fi
  sleep 2
done
if [[ "$ready" != 1 ]]; then
  compose logs
  echo "Checkout did not become ready" >&2
  exit 1
fi

normal_code="$(curl --silent --output /dev/null --dump-header "$NORMAL_HEADERS" --write-out '%{http_code}' "$BASE_URL/checkout")"
slow_code="$(curl --silent --output /dev/null --dump-header "$SLOW_HEADERS" --write-out '%{http_code}' "$BASE_URL/checkout/slow")"
[[ "$normal_code" == 200 ]] || { echo "Expected normal request HTTP 200, got $normal_code" >&2; exit 1; }
[[ "$slow_code" == 503 ]] || { echo "Expected slow request HTTP 503, got $slow_code" >&2; exit 1; }

normal_trace="$(awk 'tolower($1) == "x-atlas-trace-id:" { gsub("\r", "", $2); print $2 }' "$NORMAL_HEADERS")"
slow_trace="$(awk 'tolower($1) == "x-atlas-trace-id:" { gsub("\r", "", $2); print $2 }' "$SLOW_HEADERS")"
[[ -n "$normal_trace" && -n "$slow_trace" ]] || { echo "A request did not return its trace ID" >&2; exit 1; }
node "$SCRIPT_DIR/verify-traces.mjs" "$normal_trace" "$slow_trace"

echo "Local request checks passed: normal=$normal_code slow=$slow_code"
echo "Jaeger UI: http://127.0.0.1:16686 (allow a few seconds for OTLP export)"
echo "Application logs use JSON trace_id fields; also inspect the corresponding logs in Jaeger and record the IDs."
compose logs --no-color
echo "Stopping only Compose project $PROJECT"
