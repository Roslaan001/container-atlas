# Batch "stuck in RUNNABLE": time-limit action did not fire (Fargate)

Captured 2026-11-20 around 06:30 UTC in eu-west-2, during the second run of `labs/batch-first-job/lab-test.sh`.
The run was interrupted after step 5, so the stack and the two jobs stayed up for about 6.4 hours.

## Setup
- Compute environment `atlas-lab-fargate`: managed, FARGATE, `maxvCpus` 4, VALID and healthy.
- Queue `atlas-lab-queue`: `jobStateTimeLimitActions` CANCEL after 600 s for
  `MISCONFIGURATION:COMPUTE_ENVIRONMENT_MAX_RESOURCE` and `MISCONFIGURATION:JOB_RESOURCE_REQUIREMENT`.
- `report-big`: VCPU=8, MEMORY=16384. That's a valid Fargate size, but larger than the compute environment's 4-vCPU maximum.
  Submitted 00:07:45 UTC.
- `report-small-behind`: VCPU=0.25, MEMORY=512. Submitted 00:08:47 UTC.

## Observed (about 6h22m after submission)
- Both jobs were RUNNABLE, with no attempts. `describe-jobs` returned **no `statusReason` field** for either job.
- The queue snapshot shows `report-big` at the front and `report-small-behind` behind it. `totalCapacityUsage` is empty.
- The CANCEL action never fired. The small job, which could run, was blocked for the whole time.

## Reading
The time-limit action applies only to jobs that Batch has given one of the listed reasons. AWS documents
`COMPUTE_ENVIRONMENT_MAX_RESOURCE` as "All compute environments have a `maxvCpus` parameter that is
smaller than the job requirements". That describes this job, but Batch never set the reason on this Fargate queue.
The AWS docs neither include nor exclude Fargate for these reasons.
Sources: job_stuck_in_runnable_misconfiguration.html and job_stuck_in_runnable_time_limit_actions.html in the
AWS Batch user guide.

## Reproduced on purpose
The same day, `lab-test.sh` step 5 resubmitted both jobs and watched the big job for 660 s. It stayed RUNNABLE
with no `statusReason` and was not cancelled. After a manual `terminate-job`, the small job SUCCEEDED 74 s later.
The captures are in `../captures-2026-11-20-lab/`.

## Files
- `stuck-jobs.json`: `describe-jobs` for both stuck jobs
- `queue-snapshot.json`: `get-job-queue-snapshot`
- `job-queue.json` and `compute-environment.json`: the queue and compute environment configuration
- `all-jobs.json`: every job in the queue from both runs
- `captured-at.txt`: capture time and AWS CLI version
