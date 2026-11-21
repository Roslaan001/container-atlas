# Evidence: Fargate task sizes and limits

Measurements for [`content/docs/fargate/task-sizes-and-limits.md`](../../content/docs/fargate/task-sizes-and-limits.md).

`reproduce.sh` registers ECS task definitions that require Fargate and records which CPU and memory pairs and
container settings AWS accepts. AWS validates them at registration, so nothing runs and nothing is billed.
Every definition it registers is deregistered and deleted at the end.

- `run-2026-11-21.log` and `run-2026-11-21-2.log`: two identical runs of the nine sample pairs and the container settings.
- `run-2026-11-21-3.log`: the script extended to every pair in the Fargate size table (77 accepted of 77) and the
  32 vCPU sizes. Its cleanup ends with `Size of TaskDefinition references list cannot exceed 10`: the deregistration
  worked (`active … left: 0`), but `DeleteTaskDefinitions` takes at most 10 definitions per call. The 84 inactive
  definitions were deleted by hand in batches of 10 the same day, and the script now deletes in batches.
