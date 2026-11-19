# Lab: your first Lambda function from a container image

Files for [`content/docs/lambda/container-first-function.mdx`](../../content/docs/lambda/container-first-function.mdx).

| File | Purpose |
|---|---|
| `stack.yaml` | ECR repository (immutable tags, scan on push) and the function's execution role |
| `app/v1`, `app/v2` | The function, without and with pandas |
| `measure.sh` | Invokes the function and prints Lambda's REPORT line; `cold` forces new execution environments |
| `cleanup.sh`, `verify-cleanup.sh` | Remove everything, then prove it's gone |
| `lab-test.sh` | Maintainer script: runs the whole lab end to end in AWS, including cleanup. Needs Podman. |

Last verified end to end in eu-west-2 on 2026-11-20, twice.
