# Evidence: ECS task and container memory

Measurements for [`content/docs/ecs/task-memory.md`](../../content/docs/ecs/task-memory.md).

`reproduce-ecs.sh` deploys `stack.yaml` (a VPC with one public subnet, an ECS cluster, a log group with 1-day retention
and a task execution role), runs five 0.25 vCPU / 512 MiB Fargate tasks whose worker allocates memory 8 MiB at a
time, tries to register two invalid task definitions, prints the results and deletes everything on exit. Cost: a few
US cents. If it's interrupted hard, delete the stack `atlas-ecs-memory` and any ACTIVE task definitions named
`atlas-mem-*`.

`run-2026-11-20.log` is the full output of the run in eu-west-2 on 2026-11-20 (AWS CLI 2.41.2). `run-2026-11-21.log` is a second run on 2026-11-21 with the same results; only IDs, timings and the random test secret differ.

## EC2 launch type: what decides placement (2026-11-21)

`ec2-placement.sh` (stack `ec2-stack.yaml`) starts one t3.small ECS container instance (1,913 MiB registered) and
places tasks of three bridge-mode task definitions one at a time until ECS refuses. `ec2-placement-2026-11-21.log`:
`memoryReservation: 256` fitted 7 tasks; `memoryReservation: 256` with `memory: 1024` also 7; `memory: 1024` alone 1.
Each run ended with `RESOURCE:MEMORY`. The stack was deleted and no instance was left. About US$0.02.
