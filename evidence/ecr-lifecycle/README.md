# Evidence: ECR lifecycle policies

Measurements for [`content/docs/ecr/lifecycle-policies.md`](../../content/docs/ecr/lifecycle-policies.md).

- `reproduce.sh` previews lifecycle policies against a repository of releases, pull-request builds and untagged
  images, then deletes the repository. Previews delete nothing. Output: `run-2026-11-21.log` and
  `run-2026-11-21-2.log` (two runs; only image sizes differ, by a byte or two).
- `apply.sh` sets the same policy for real and checks later what ECR actually expired. AWS says a policy takes
  effect within 24 hours. `apply.sh start` pushes the images and sets the policy, `apply.sh check` lists what's
  left, `apply.sh cleanup` deletes the repository. `apply-2026-11-21.log`: the preview predicted v1, v2, v3,
  pr-101, pr-102 and one untagged image would expire. At 91 minutes nothing had gone; at 187 minutes exactly those
  six had. `cloudtrail-2026-11-21.txt` (from `aws cloudtrail lookup-events`, event name `PolicyExecutionEvent`)
  dates the expiry to 19:02:48 UTC, 98 minutes after the policy was set at 17:23:52, and shows which rule expired
  each image. The repository was then deleted.
