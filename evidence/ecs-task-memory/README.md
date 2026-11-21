# Evidence: ECS task and container memory

Measurements for [`content/docs/ecs/task-memory.md`](../../content/docs/ecs/task-memory.md).

`reproduce-ecs.sh` deploys `stack.yaml` (a VPC with one public subnet, an ECS cluster, a log group with 1-day retention
and a task execution role), runs five 0.25 vCPU / 512 MiB Fargate tasks whose worker allocates memory 8 MiB at a
time, tries to register two invalid task definitions, prints the results and deletes everything on exit. Cost: a few
US cents. If it's interrupted hard, delete the stack `atlas-ecs-memory` and any ACTIVE task definitions named
`atlas-mem-*`.

`run-2026-11-20.log` is the full output of the run in eu-west-2 on 2026-11-20 (AWS CLI 2.41.2). `run-2026-11-21.log` is a second run on 2026-11-21 with the same results; only IDs, timings and the random test secret differ.
