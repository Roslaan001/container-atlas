#!/usr/bin/env bash
# probe.sh <url> <seconds>
# Requests the URL every 2 seconds and prints a line whenever the answer changes (HTTP status and
# the app version), then a summary. Shows whether a deployment caused errors or downtime.
set -uo pipefail
url=$1; dur=$2; t0=$(date +%s); last=""; n=0; bad=0
summary() { echo "probe: $n requests, $bad not HTTP 200"; }
trap 'summary; exit 0' TERM INT
while [ $(( $(date +%s) - t0 )) -lt "$dur" ]; do
  r=$(curl -s -m 5 -w ' %{http_code}' "$url" 2>/dev/null)
  code=${r##* }; ver=$(echo "${r% *}" | sed -nE 's/.*"version": "([^"]+)".*/\1/p')
  n=$((n+1)); [ "$code" = 200 ] || bad=$((bad+1))
  now="HTTP $code ${ver:-}"
  if [ "$now" != "$last" ]; then echo "[$(( $(date +%s) - t0 ))s] $now"; last=$now; fi
  sleep 2 & wait $!
done
summary
