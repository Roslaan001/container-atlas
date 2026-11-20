#!/usr/bin/env bash
# Maintainer script: runs the whole lab and the "stuck in RUNNABLE" evidence non-interactively,
# including cleanup. Mirrors the commands on the lab and incident pages. About 25 minutes, most of
# it watching whether the queue's 10-minute time-limit action cancels the job that can never run.
set -euo pipefail
cd "$(dirname "$0")"
export AWS_REGION=${AWS_REGION:-eu-west-2}
# Retry AWS API calls through short network interruptions.
export AWS_RETRY_MODE=standard AWS_MAX_ATTEMPTS=10
Q=atlas-lab-queue
trap './cleanup.sh; ./verify-cleanup.sh' EXIT
t0=$(date +%s); el() { echo "[$(( $(date +%s) - t0 ))s] $*"; }
logs() { aws logs filter-log-events --log-group-name /container-atlas/batch-lab --log-stream-name-prefix "$1" --query 'events[].message' --output text | tr '\t' '\n' || echo "(could not read logs)"; }

el "step 1: stack"
aws cloudformation deploy --stack-name atlas-lab-batch --template-file stack.yaml --capabilities CAPABILITY_IAM \
  --tags project=container-atlas lab=batch-first-job >/dev/null
aws batch describe-compute-environments --compute-environments atlas-lab-fargate --query 'computeEnvironments[0].[state,status]' --output text

el "step 2: one job"
J1=$(aws batch submit-job --job-name report-once --job-queue $Q --job-definition atlas-lab-report --query jobId --output text)
./watch-job.sh "$J1"
aws batch describe-jobs --jobs "$J1" --query 'jobs[0].[createdAt,startedAt,stoppedAt,container.exitCode,container.logStreamName]' --output text
logs report/

el "step 3: an array job of 5"
J2=$(aws batch submit-job --job-name report-all-regions --job-queue $Q --job-definition atlas-lab-report --array-properties size=5 --query jobId --output text)
./watch-job.sh "$J2"
for i in 0 1 2 3 4; do aws batch describe-jobs --jobs "$J2:$i" --query 'jobs[0].[jobId,status,startedAt,stoppedAt]' --output text; done

el "step 4: retries"
J3=$(aws batch submit-job --job-name flaky --job-queue $Q --job-definition atlas-lab-flaky --query jobId --output text)
./watch-job.sh "$J3"
aws batch describe-jobs --jobs "$J3" --query 'jobs[0].attempts[].[container.exitCode,container.reason || `-`,startedAt,stoppedAt]' --output text
logs flaky/

el "step 5 (incident evidence): a job that needs more than the compute environment's 4 vCPUs"
BIG=$(aws batch submit-job --job-name report-big --job-queue $Q --job-definition atlas-lab-report \
  --container-overrides 'resourceRequirements=[{type=VCPU,value=8},{type=MEMORY,value=16384}]' --query jobId --output text)
sleep 60
SMALL=$(aws batch submit-job --job-name report-small-behind --job-queue $Q --job-definition atlas-lab-report --query jobId --output text)
# Watch past the queue's 600-second time limit. On 2026-11-20 Batch set no statusReason on the big job,
# so the CANCEL action never fired; this records whether that still happens.
el "watching the big job for 11 minutes (the queue's time limit is 10)"
./watch-job.sh "$BIG" 660
el "small job: $(aws batch describe-jobs --jobs "$SMALL" --query 'jobs[0].[status,statusReason]' --output text)"
OUT=${EVIDENCE_DIR:-../../evidence/batch-stuck-runnable/captures-$(date -u +%F)-lab}
mkdir -p "$OUT"
aws batch describe-jobs --jobs "$BIG" "$SMALL" > "$OUT/stuck-jobs.json"
aws batch get-job-queue-snapshot --job-queue $Q > "$OUT/queue-snapshot.json"
aws batch describe-job-queues --job-queues $Q > "$OUT/job-queue.json"
{ date -u +%FT%TZ; aws --version; } > "$OUT/captured-at.txt"
el "evidence saved to $OUT"
el "resolution: cancel the big job ourselves; the small job should then run"
aws batch terminate-job --job-id "$BIG" --reason "Needs 8 vCPUs; compute environment max is 4" >/dev/null
./watch-job.sh "$SMALL" 300
aws batch describe-jobs --jobs "$BIG" "$SMALL" --query 'jobs[].[jobName,status,statusReason,createdAt,startedAt,stoppedAt]' --output text
el "step 6: cleanup (runs from the EXIT trap)"
