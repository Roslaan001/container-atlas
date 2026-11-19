# Evidence: containers that exit immediately

Scripts that reproduce the evidence used in [`content/docs/incidents/container-exits-immediately.mdx`](../../content/docs/incidents/container-exits-immediately.mdx) and [`content/docs/foundations/exit-codes-lifecycle.md`](../../content/docs/foundations/exit-codes-lifecycle.md).

| Script | Where it runs | Cost |
|---|---|---|
| `reproduce-ecs.sh` | Your AWS account, ECS on Fargate | A few US cents. Read the header of the script first. |
| `../eks/manifests.yaml` | The EKS Auto Mode lab cluster | Part of the EKS lab's cost. See `../eks/README.md`. |

The local evidence in the lesson comes from running the same `app/billing_sync.py` with `podman run`, as shown on the lesson page.

## Results from the last ECS run (eu-west-2, 2026-11-19)

| Case | Result |
|---|---|
| Missing `DATABASE_URL`, one-off task | `EssentialContainerExited`, container exit code 1, `KeyError: 'DATABASE_URL'` in the logs |
| Successful run, one-off task | `EssentialContainerExited`, container exit code 0 |
| Command typo (`pyhton`) | `TaskFailedToStart`, `CannotStartContainerError: … exec: "pyhton": executable file not found in $PATH`, no exit code |
| Entrypoint not executable | `TaskFailedToStart`, `CannotStartContainerError: … exec: "/etc/passwd": permission denied`, no exit code |
| Exit 0 and missing env as **services** with the circuit breaker on | A new task about every 50 seconds; after 3 failed tasks the deployment was marked `FAILED` ("tasks failed to start") and the service stopped launching tasks |
