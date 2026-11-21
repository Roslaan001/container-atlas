# Evidence: health checks

`reproduce-ecs.sh` reproduces the evidence for [`service-never-stable.mdx`](../../content/docs/incidents/service-never-stable.mdx) and the ECS half of [`health-checks.md`](../../content/docs/foundations/health-checks.md). The Kubernetes probe evidence comes from `../eks/manifests-round2.yaml`.

**Cost:** well under US$0.50. One ALB and seven small Fargate services for about 20 minutes. Read the script header first. Everything is deleted on exit, including on failure.

## Results (ECS on Fargate, eu-west-2, 2026-11-19; target groups at 10 s interval, thresholds 2)

| Service | Target health | Deployment |
|---|---|---|
| control (`/healthz`) | healthy | COMPLETED, 0 failed tasks |
| wrong-path (`/` → 404) | `Target.ResponseCodeMismatch` `[404]` | FAILED after 3 failed tasks |
| blocked (no SG rule from the ALB) | `Target.Timeout` | FAILED after 3 failed tasks |
| slow (120 s startup, no grace period) | healthy in the end | COMPLETED with 2 failed tasks |
| slow-grace (grace period 180 s) | healthy | COMPLETED, 0 failed tasks |
| container-hc (`curl` not in image) | n/a | FAILED: `Task failed container health checks` |
| container-hc-fixed (Python urllib) | n/a | COMPLETED, `HEALTHY` |

Requests to `/wrong-path/orders` through the ALB returned 200 while its only target was unhealthy (ALB fail-open).

## Second run (2026-11-21)

`run-2026-11-21.log` (account ID masked) gave the same outcome for every service: control and slow-grace completed
cleanly; wrong-path (`Target.ResponseCodeMismatch`) and blocked (`Target.Timeout`) failed after 3 tasks; slow
completed after ECS replaced 2 tasks that failed the load balancer's health checks; container-hc failed its container
health check (`UNHEALTHY`) and container-hc-fixed reported `HEALTHY`. The ALB fail-open request above was a manual
check in the first run and isn't part of the script.
