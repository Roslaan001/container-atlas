# Evidence: Exit code 137

Scripts that reproduce the evidence used in [`content/docs/incidents/exit-code-137.mdx`](../../content/docs/incidents/exit-code-137.mdx) and [`content/docs/practices/handle-sigterm.md`](../../content/docs/practices/handle-sigterm.md). Re-run them when revalidating those pages.

| Script | Where it runs | Cost |
|---|---|---|
| `reproduce-local.sh` | Docker or Podman on your machine | Free |
| `reproduce-ecs.sh` | Your AWS account, ECS on Fargate | A few US cents. Read the header of the script first. |

`reproduce-ecs.sh` creates everything from `stack.yaml` and deletes it again when it exits, including when it fails. If the script is interrupted hard (for example, the machine loses power), delete the CloudFormation stack `atlas-ecs-evidence` and any ACTIVE task definitions whose names start with `atlas-` by hand.

## Results from the last run

**ECS on Fargate, eu-west-2, platform version 1.4.0, 2026-11-19:**

| Task | Task `stopCode` | Container `exitCode` | Container `reason` | Stop time |
|---|---|---|---|---|
| worker, 128 MiB container limit | EssentialContainerExited | 137 | OutOfMemoryError: container killed due to memory usage | n/a |
| worker, 512 MiB task limit only | EssentialContainerExited | 137 | OutOfMemoryError: container killed due to memory usage | n/a |
| api, no SIGTERM handler | UserInitiated | 137 | (none) | 21.4 s |
| api, SIGTERM handler | UserInitiated | 0 | (none) | 12.4 s |
| api, `initProcessEnabled` | UserInitiated | 143 | (none) | 12.6 s |

A second run the same day gave identical codes and reasons, with stop times of 21.4 s, 11.7 s and 13.0 s.
