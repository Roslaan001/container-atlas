# Evidence: ECR lifecycle policies

Measurements for [`content/docs/ecr/lifecycle-policies.md`](../../content/docs/ecr/lifecycle-policies.md).

- `reproduce.sh` previews lifecycle policies against a repository of releases, pull-request builds and untagged
  images, then deletes the repository. Previews delete nothing. Output: `run-2026-11-21.log` and
  `run-2026-11-21-2.log` (two runs; only image sizes differ, by a byte or two).
- `apply.sh` sets the same policy for real and checks later what ECR actually expired. AWS says a policy takes
  effect within 24 hours. `apply.sh start` pushes the images and sets the policy, `apply.sh check` lists what's
  left, `apply.sh cleanup` deletes the repository. `apply-2026-11-21.log`: the preview predicted v1, v2, v3,
  pr-101, pr-102 and one untagged image would expire; 91 minutes after the policy was set, nothing had been
  expired yet.
