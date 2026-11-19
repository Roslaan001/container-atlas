#!/usr/bin/env bash
# measure.sh <function> <cold|warm> [count]
# Invokes the function and prints Lambda's own REPORT line. For "cold", it first changes an
# environment variable, which makes Lambda start new execution environments.
set -euo pipefail
export AWS_REGION=${AWS_REGION:-eu-west-2}
fn=$1; mode=$2; n=${3:-3}
for i in $(seq 1 "$n"); do
  if [ "$mode" = cold ]; then
    aws lambda update-function-configuration --function-name "$fn" \
      --environment "Variables={FORCE_COLD_START=$(date +%s%N)}" >/dev/null
    aws lambda wait function-updated-v2 --function-name "$fn"
  fi
  out=$(mktemp)
  log=$(aws lambda invoke --function-name "$fn" --payload '{}' --cli-binary-format raw-in-base64-out \
        --log-type Tail --query LogResult --output text "$out" | base64 -d)
  report=$(echo "$log" | grep -o 'REPORT.*' | tr '\t' ' ')
  init=$(echo "$report" | grep -oE 'Init Duration: [0-9.]+ ms' || echo 'Init Duration: none (warm)')
  dur=$(echo "$report" | grep -oE ' Duration: [0-9.]+ ms' | head -1)
  mem=$(echo "$report" | grep -oE 'Max Memory Used: [0-9]+ MB')
  echo "$mode #$i: $init |$dur | $mem | response: $(cat "$out")"
done
