# Evidence: ECS secrets and non-root containers

Measurements for [`content/docs/security/secrets.md`](../../content/docs/security/secrets.md) and
[`content/docs/security/non-root.md`](../../content/docs/security/non-root.md).

`reproduce-ecs.sh` creates one Secrets Manager secret and one Parameter Store SecureString with random values (never
printed), deploys `stack.yaml` (a VPC, an ECS cluster, a log group with 1-day retention, a basic execution role and
one that may read exactly that secret and parameter), runs six short Fargate tasks, changes the secret while one
runs, prints the results with the account ID replaced by 111122223333, and deletes everything on exit (the secret
without a recovery window). Cost: a few US cents. If it's interrupted hard, delete the stack `atlas-ecs-secrets`,
the secret `atlas-evidence/db-password`, the parameter `/atlas-evidence/api-url` and any ACTIVE task definitions
named `atlas-sec-*` or `atlas-run-*`.

`run-2026-11-20.log` is the full output of the run in eu-west-2 on 2026-11-20 (AWS CLI 2.41.2). `run-2026-11-21.log` is a second run on 2026-11-21 with the same results; only IDs, timings and the random test secret differ.
