# Container Atlas sandbox

60-minute AWS sessions for the sandbox labs, in accounts the project pays for. Why it's built this way, and its limits: [ADR 0004](../docs/adr/0004-hosted-sandbox.md).

| Part | Where | What it does |
|---|---|---|
| Guardrails, budget, cleanup | `infra/management.yaml` | The Sandbox OU and its service control policies, the US$20 budget that attaches a deny-all policy at 100%, the cleanup and watchdog function, and the broker's IAM user |
| Account baseline | `infra/account-baseline.yaml` | In every sandbox account: a VPC, private S3 route, locked workload and endpoint security groups, and tightly scoped ECS and Lambda roles |
| Cleanup and watchdog | `cleanup/handler.py` | Wipes an account after a session; provisions private service endpoints for active leases; every minute stops oversized tasks and approves only the bounded lab Lambda |
| Broker | `apps/sandbox-broker/` | AWS Lambda + HTTP API + DynamoDB are provisioned; the Cloudflare Worker remains active until D1 import and OAuth cutover |

## Broker migration status

The AWS broker stack is deployed in `eu-west-1`. Run `./sandbox/deploy.sh broker-infra` to update its code and cleanup mirroring after changes. The current API endpoint is `https://5weyms36g2.execute-api.eu-west-1.amazonaws.com`. It is not ready to serve learners yet: the Lambda OAuth/session secrets have not been configured, D1 history has not been imported, and the current Sandbox OU account does not have the `AtlasLearner` or `AtlasBroker` baseline roles. The organization policy currently blocks the baseline StackSet's CloudFormation `DescribeStacks` call in `eu-west-1`; resolve that before opening sandbox accounts or cutting over.

After the account baseline is available and has been verified, use this order:

1. Set `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, and a random `SESSION_SECRET` of at least 32 characters in the local shell. The values are read directly from the shell and are not printed by the deployment script.
2. Run `./sandbox/deploy.sh broker-pause`, then wait for every session to end and every account cleanup to finish.
3. Run `./sandbox/deploy.sh broker-import` to copy D1 account and lease history. The importer refuses to proceed while any lease is active or any account is leased or cleaning.
4. Change the GitHub OAuth app callback URL to `https://5weyms36g2.execute-api.eu-west-1.amazonaws.com/callback`, then run `./sandbox/deploy.sh broker-secrets`.
5. Update the broker link in the sandbox site/docs, exercise login, lease start/end, cleanup, expiry, quotas and learner credentials, then direct learners to the AWS endpoint. Keep the Worker paused for rollback until the AWS broker is verified.

To resume the legacy Worker during rollback, run `./sandbox/deploy.sh broker-resume` and restore the GitHub OAuth callback. AWS secrets are not fetched from Cloudflare; configure them locally as environment variables before running `broker-secrets`.

## Beta settings

The sandbox launches as a beta with a US$20 budget. The broker caps use at two 60-minute sessions a day. ECS sessions incur Fargate and temporary VPC endpoint charges; the budget check can lag, so the cap and short lease are separate safeguards.

| Setting | Beta value | Where |
|---|---|---|
| Sessions per person | 5 every 30 days, at most 3 a day | `LIMITS` in `apps/sandbox-broker/src/rules.ts` |
| Sessions per day, site-wide | 2 (at most 60 hours of learner compute a month) | `DAILY_SESSION_CAP` in `wrangler.jsonc` |
| Who can join | Everyone with a GitHub account 90+ days old; set `BETA_TESTERS` to a comma-separated list of GitHub logins for a closed beta | `BETA_TESTERS` in `wrangler.jsonc` |
| Public load balancer step | Optional in the ECS lab | `content/docs/sandbox/ecs-private-service.md` |

Each active lease creates four one-AZ interface endpoints (ECR API, ECR Docker, CloudWatch Logs and ECS Exec); cleanup removes them at session end. An S3 Gateway endpoint remains in the baseline and has no hourly endpoint charge. AWS rounds interface endpoint usage by hour, and Fargate, logs, public load balancers, and data transfer can add cost. Check the current regional rates before changing the daily cap. To leave beta, raise the budget (`MonthlyBudgetUsd` in `infra/management.yaml`) and `DAILY_SESSION_CAP` together, and remove the beta labels from the broker (`src/html.ts`) and the sandbox pages.

## Set up (once)

Use an AWS Organizations management account you control. The safest option is a dedicated AWS Organization. You can also use an existing Organization by creating a new `Sandbox` OU and new member accounts there; the policies, account baseline, cleanup, broker role assumptions, and monthly budget must stay scoped to that OU and its accounts. Leave existing member accounts where they are. This shares the management account and consolidated billing with the rest of the Organization.

The owner needs a budget notification email, a unique email address for each new sandbox account, and GitHub and Cloudflare access. AWS account creation is not free infrastructure: learner ECS sessions and the watchdog can incur charges.

1. **Prepare AWS Organizations.** Sign in to its management account (the current account can be used if you accept shared billing and management). Turn on MFA for the root user and use an administrator CLI profile, for example `atlas-sandbox-admin`. The deployment creates a `Sandbox` OU. It does not move or alter existing member accounts.
2. **Create a GitHub OAuth app** (GitHub → Settings → Developer settings → OAuth Apps → New):
   - Homepage URL: `https://container-atlas.abdulsomad005.workers.dev`
   - Authorization callback URL: `https://container-atlas-sandbox.abdulsomad005.workers.dev/callback`
   - Keep the client ID, and generate a client secret.
3. **Use the provisioned D1 database.** The EU `atlas-sandbox` database is already bound in `wrangler.jsonc`. Apply or refresh its schema with a Cloudflare credential that has D1 edit access:
   ```console
   npx wrangler d1 execute atlas-sandbox --remote --file schema.sql
   ```
4. **Deploy the AWS side** with the management account credentials. The management stack creates the OU, guardrails, cleanup function, and broker identity. The $20 budget and its automatic stop action are created only after the first sandbox member account exists, and are filtered to the member account IDs in the Sandbox OU:
   ```console
   export AWS_PROFILE=atlas-sandbox-admin
   export CALLBACK_SECRET=$(openssl rand -hex 32)   # keep it for step 6
   BUDGET_EMAIL=you@example.com ./sandbox/deploy.sh infra
   aws iam create-access-key --user-name atlas-sandbox-broker   # for step 6; don't save it anywhere else
   ```
   Confirm the budget subscription email that AWS sends.
5. **Add sandbox accounts.** Each needs its own unique email address; plus-addressing works with most providers. Start with one if that is all you can provision; only one learner can use that account at a time. Each new account is added to the monthly budget filter automatically:
   ```console
   ./sandbox/deploy.sh add-account you+atlas-sbx-1@example.com atlas-sbx-1
   ./sandbox/deploy.sh add-account you+atlas-sbx-2@example.com atlas-sbx-2
   ```
   When `./sandbox/deploy.sh status` shows the baseline `SUCCEEDED` for an account, add it to the pool with the `INSERT` command the script printed. If the budget filter needs to be refreshed, run `./sandbox/deploy.sh sync-budget`.
6. **Deploy the legacy Worker** (only for initial or rollback operation before AWS cutover):
   ```console
   cd apps/sandbox-broker
   # Set MANAGEMENT_ACCOUNT_ID in wrangler.jsonc, then:
   for s in AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY GITHUB_CLIENT_ID GITHUB_CLIENT_SECRET CALLBACK_SECRET; do npx wrangler secret put $s; done
   openssl rand -hex 32 | npx wrangler secret put SESSION_SECRET
   npx wrangler deploy
   ```
7. **Check the quotas** in one sandbox account (Service Quotas, eu-west-1): *Fargate On-Demand vCPU resource count* and Lambda *Concurrent executions*. New accounts start low, which is what we want. Note the values in `docs/adr/0004-hosted-sandbox.md`.
8. **Run the end-to-end test** below before linking the sandbox from the site.
9. **Go live.** Remove `draft: true` from the pages in `content/docs/sandbox/`, set each lab's status and `environment: aws` to what the end-to-end run showed, add `{ label: 'Hosted sandbox (beta)', collapsed: true, items: section('sandbox') }` to the *Library* group in `apps/website/astro.config.mjs`, and link it from the homepage.

## End-to-end test

Run as a learner, with a second GitHub account older than 90 days if you have one:

- [ ] Sign in, start a session, wait for private network setup to complete, open CloudShell, and run `aws sts get-caller-identity`. The ARN ends in `AtlasLearner/gh-<login>`.
- [ ] Each guardrail refuses: `aws ec2 run-instances …`, `aws ec2 authorize-security-group-ingress --group-name atlas-tasks …`, `aws s3 ls`, `aws iam create-user --user-name x`, a Lambda function URL with `--auth-type NONE`, and any command with `--region us-east-1`.
- [ ] Both sandbox labs, end to end, including all three ways of reaching the service.
- [ ] A task with 2 vCPU is stopped within about a minute; an unbounded, unapproved or oversized Lambda function cannot be invoked, and the approved lab function is limited to 1,024 MB, 60 seconds and concurrency 1.
- [ ] A task can pull an image, write logs and use ECS Exec through private endpoints, but cannot reach arbitrary internet destinations.
- [ ] End the session. Within a few minutes the account is `available` again (`SELECT * FROM accounts`), and the old CLI credentials are refused.
- [ ] Let a session expire. The same happens, and an open console tab stops working.

## Run it

- **Budget reached.** AWS attaches `atlas-sandbox-budget-stop` to the Sandbox OU and the broker stops starting sessions. To reopen next month, detach it: `aws organizations detach-policy --policy-id <id> --target-id <Sandbox OU id>`. Budget data lags by hours, so the daily session cap (`DAILY_SESSION_CAP`, 2) is an independent guardrail.
- **A quarantined account** wasn't left empty by cleanup. The reason is in `accounts.note` and in the cleanup function's logs (`/aws/lambda/atlas-sandbox-cleanup`). Fix it by hand, then run cleanup again: `aws lambda invoke --function-name atlas-sandbox-cleanup --payload '{"mode":"clean","account_id":"<id>","lease_id":"<lease_id>"}' --cli-binary-format raw-in-base64-out /dev/stdout`. (The account must be in `cleaning` status with that `lease_id` for the result to be recorded.)
- **Abuse report from AWS.** End the session (`UPDATE leases SET expires_at = 0 WHERE account_id = '<id>' AND ended_at IS NULL`; the next sweep cleans it), check CloudTrail in the sandbox account for the GitHub user ID in `sourceIdentity`, and block the user.
- **Rotate the broker key** every 90 days: create a new key, `wrangler secret put` both values, then delete the old key.
- **Change the cleanup code:** `./sandbox/deploy.sh code`. Tests: `python -m pytest sandbox/cleanup` (needs `boto3`, `moto[all]` and `pytest`).
