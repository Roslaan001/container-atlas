#!/usr/bin/env bash
# wait-env.sh <Ready|Terminated> [max-seconds]
# Waits for the lab environment to reach a status, printing its events and status changes with the
# time since this script started.
set -uo pipefail
cd "$(dirname "$0")"; . ./common.sh
want=$1; max=${2:-2400}; t0=$(date +%s); since=$(date -u +%FT%TZ); last=""
# Fail fast on a stalled connection instead of hanging: on 2026-11-20 one status call hung for 13 minutes.
T="--cli-connect-timeout 10 --cli-read-timeout 20"
while :; do
  aws elasticbeanstalk describe-events $T --environment-name $ENV_NAME --start-time "$since" \
    --query 'reverse(Events)[].[EventDate,Severity,Message]' --output text 2>/dev/null |
    while IFS=$'\t' read -r d sev msg; do [ -n "$d" ] && echo "[$(( $(date +%s) - t0 ))s] event $sev: $msg"; done
  since=$(date -u +%FT%TZ)
  s=$(aws elasticbeanstalk describe-environments $T --environment-names $ENV_NAME --include-deleted \
    --query 'Environments[0].[Status,Health,HealthStatus]' --output text 2>/dev/null) || { sleep 10; continue; }
  if [ "$s" != "$last" ]; then echo "[$(( $(date +%s) - t0 ))s] status: $s"; last=$s; fi
  case "$s" in "$want"*) exit 0 ;; esac
  if [ $(( $(date +%s) - t0 )) -ge "$max" ]; then echo "[$(( $(date +%s) - t0 ))s] still not $want after ${max}s" >&2; exit 1; fi
  sleep 15
done
