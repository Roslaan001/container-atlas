#!/usr/bin/env bash
# watch-job.sh <job-id> [max-seconds]
# Prints each status change of an AWS Batch job with the time since this script started, and the
# statusReason if there is one. For array jobs it also prints how many children are in each state.
set -uo pipefail
export AWS_REGION=${AWS_REGION:-eu-west-2}
export AWS_RETRY_MODE=standard AWS_MAX_ATTEMPTS=10
id=$1; max=${2:-900}; t0=$(date +%s); last=""
while :; do
  json=$(aws batch describe-jobs --jobs "$id" --query 'jobs[0].{s: status, r: statusReason, a: arrayProperties.statusSummary}' --output json) || { sleep 5; continue; }
  status=$(echo "$json" | python3 -I -c 'import json,sys; print(json.load(sys.stdin)["s"])')
  line=$(echo "$json" | python3 -I -c '
import json, sys
d = json.load(sys.stdin)
out = d["s"]
if d.get("r"): out += "  reason: " + d["r"]
if d.get("a"): out += "  children: " + ", ".join(f"{k}={v}" for k, v in d["a"].items() if v)
print(out)')
  if [ "$line" != "$last" ]; then echo "[$(( $(date +%s) - t0 ))s] $line"; last=$line; fi
  case "$status" in SUCCEEDED|FAILED) break ;; esac
  if [ $(( $(date +%s) - t0 )) -ge "$max" ]; then echo "[$(( $(date +%s) - t0 ))s] still $status after ${max}s, stopped watching"; break; fi
  sleep 5
done
