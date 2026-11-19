#!/usr/bin/env bash
# Reproduces the local evidence for the "Exit code 137" incident. Needs Docker or Podman. Costs nothing.
set -euo pipefail
cd "$(dirname "$0")"
RT=${RUNTIME:-$(command -v podman || command -v docker)}
IMG=docker.io/library/python:3.13-alpine
state() { "$RT" inspect "$1" --format 'ExitCode={{.State.ExitCode}} OOMKilled={{.State.OOMKilled}}'; "$RT" rm "$1" >/dev/null; }

echo "== report-worker: 64 MiB limit"
"$RT" run --name atlas-worker --memory=64m --memory-swap=64m -v "$PWD/app:/app:ro,Z" "$IMG" python /app/worker.py || true
state atlas-worker

for v in ignore-sigterm handler; do
  echo "== api-$v: stop with a 10 s timeout"
  "$RT" run -d --name atlas-api -v "$PWD/app:/app:ro,Z" "$IMG" python "/app/api-$v.py" >/dev/null
  sleep 2
  start=$(date +%s.%N); "$RT" stop -t 10 atlas-api >/dev/null; end=$(date +%s.%N)
  echo "stop took $(echo "$end - $start" | bc) s"; state atlas-api
done

echo "== api-ignore-sigterm with --init"
"$RT" run -d --init --name atlas-api -v "$PWD/app:/app:ro,Z" "$IMG" python /app/api-ignore-sigterm.py >/dev/null
sleep 2; "$RT" stop -t 10 atlas-api >/dev/null; state atlas-api
