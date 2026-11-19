# Evidence: image pull failures

Script that reproduces the evidence used in [`content/docs/incidents/image-pull-failures.mdx`](../../content/docs/incidents/image-pull-failures.mdx). Re-run it when revalidating that page.

| Script | Where it runs | Cost |
|---|---|---|
| `reproduce-aws.sh` | Your AWS account: ECR and ECS on Fargate | A few US cents. Read the header of the script first. |

It runs four tasks: a control that works, a tag that doesn't exist, an execution role with no permissions, and a private subnet with no route to ECR. Everything is created from `stack.yaml` and deleted when the script exits, including on failure. If it is interrupted hard, delete the CloudFormation stack `atlas-pull-evidence` and the ACTIVE task definitions in the `atlas-pull-*` families by hand.

## Results from the last run

ECS on Fargate, eu-west-2, platform version 1.4.0, 2026-11-19. Account ID replaced with 111122223333.

| Case | Time to stop | `stopCode` | `stoppedReason` starts with |
|---|---|---|---|
| control | 45 s | EssentialContainerExited (exit 0) | Essential container in task exited |
| wrong tag | 106 s | TaskFailedToStart | `CannotPullContainerError: pull image manifest has been retried 7 time(s): failed to resolve ref … not found` |
| empty execution role | 44 s | TaskFailedToStart | `ResourceInitializationError: unable to pull secrets or registry auth: … AccessDeniedException … ecr:GetAuthorizationToken` |
| private subnet, no route | 289 s | TaskFailedToStart | `ResourceInitializationError: unable to pull secrets or registry auth: The task cannot pull registry auth from Amazon ECR: There is a connection issue …` |
