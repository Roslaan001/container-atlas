# Evidence: exec format error

Scripts that reproduce the evidence used in [`content/docs/incidents/exec-format-error.mdx`](../../content/docs/incidents/exec-format-error.mdx) and [`content/docs/foundations/images-layers-platforms.md`](../../content/docs/foundations/images-layers-platforms.md). Re-run them when revalidating those pages.

| Script | Where it runs | Cost |
|---|---|---|
| `reproduce-local.sh` | Podman on an x86_64 machine without arm64 emulation | Free |
| `reproduce-aws.sh` | Your AWS account: ECR, ECS on Fargate, Lambda | A few US cents. Read the header of the script first. |

`reproduce-aws.sh` creates everything from `stack.yaml` and deletes it again when it exits, including when it fails. If it is interrupted hard, delete by hand: the CloudFormation stack `atlas-arch-evidence`, Lambda functions and `/aws/lambda/` log groups named `atlas-arch-*`, and ACTIVE task definitions in the `atlas-arch-ecs-*` families. Note that `aws ecs list-task-definitions --family-prefix` matches the whole family name, not a prefix, so list without it and filter.
