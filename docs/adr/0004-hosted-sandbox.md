# 0004: A hosted AWS sandbox for 60-minute labs

- **Status:** Accepted
- **Date:** 2026-11-21
- **Amends:** [0001](0001-static-first.md) (the website stays static; the sandbox is a separate, optional service). [0002](0002-no-hosted-account-connection.md) is unchanged: we still never touch learners' own accounts.

## Context

The AWS labs run in the learner's own account. That teaches real skills, but many learners can't or won't open an AWS account, add a card and trust a cleanup script. Hands-on sites such as Killercoda solve this with short, disposable environments. We want the same for ECS and Lambda container images, in real AWS.

Running code for strangers in accounts we pay for creates three risks: **cost** (someone runs large tasks, or mines cryptocurrency), **abuse** (someone hosts phishing or malware, and AWS reports it to us), and **leakage between learners**.

## Decision

A separate AWS Organization, with no other workloads, holds a small pool of sandbox accounts in a Sandbox OU. Code is in `sandbox/`.

| Concern | Control |
|---|---|
| Who can start a session | GitHub login. The GitHub account must be at least 90 days old. One session at a time, at most 3 a day, 10 minutes between sessions, and a site-wide cap on sessions per day. |
| How long | **60 minutes, no extensions.** The learner role's maximum session is one hour. At the end, older sessions are revoked and the account is wiped. |
| Isolation | One account per session. Learners never share an account. |
| What learners can do | Service control policies (SCPs) on the Sandbox OU, which no one in the account can change: one Region (eu-west-2); only ECS, ECR, Lambda, CloudWatch Logs and metrics, Elastic Load Balancing, CloudShell and ECS Exec; no EC2 instances, no security group changes, no NAT gateways or learner-managed VPC endpoints, no IAM changes beyond passing the pre-made roles. The cleanup role provisions four private interface endpoints only during a lease. |
| Public exposure | Nothing is reachable from the internet except by the learner. Security groups are pre-made and locked. A public load balancer's group allows only the IP address the learner started the session from. Lambda function URLs must use `AWS_IAM` auth. Lambda resource policies, ECR repository policies and SSM document sharing are denied. |
| Cost and compute abuse | A US$20 monthly AWS Budget whose action attaches a deny-all SCP to the Sandbox OU at 100%. The broker refuses new sessions at 90% and caps the site at two sessions per day. A watchdog every minute stops ECS tasks over 1 vCPU / 4 GB or beyond 4 per account. Only the fixed `atlas-sandbox-lab` Lambda can be invoked, after validation; it is capped at 1,024 MB, 60 seconds, concurrency 1, and has no general internet egress. |
| Network | No NAT gateway. The task security group permits HTTPS only to the temporary endpoint security group and the regional S3 prefix list; this still blocks arbitrary egress when a lab task has a public IP. Four one-AZ interface endpoints for ECR, Logs and ECS Exec are created for an active lease and deleted during cleanup; S3 uses a gateway endpoint. |
| Cleanup | A Lambda function deletes everything the learner could create (ECS, ELB, Lambda, ECR, logs, alarms, ENIs, sessions) and checks the account is empty. An account that isn't empty is quarantined, not reused. |

Learners reach what they build in three ways, all without exposing it publicly: from inside the account (CloudShell in the sandbox VPC, `aws lambda invoke`, signed function URL calls, ECS Exec); through Session Manager port forwarding from their own machine; and through a public load balancer that answers only their IP.

The broker code lives in `apps/sandbox-broker/`. Its current deployment is a Cloudflare Worker with a D1 database. The AWS migration adds an HTTP API and Lambda in the management account, two provisioned DynamoDB tables, a one-minute EventBridge Scheduler sweep, and an execution role in place of the long-lived IAM user key. Cleanup can mirror lease status into DynamoDB during cutover. The Worker remains the learner-facing broker until D1 history is imported and the GitHub OAuth callback and secrets are configured on the AWS endpoint. The migration must preserve the existing session eligibility and cleanup behavior.

## Consequences

- There is now something to run: a Worker, a database, a Lambda function and an AWS Organization. The website itself still builds and deploys without any of it.
- Budget data can lag by hours, so the US$20 action is a backstop, not a precise cap. Interface endpoints are billed by the hour and Fargate, public load balancers, logs, and data transfer also cost money. The two-session daily cap is intentionally conservative, but actual costs still depend on regional prices and usage. This reduces mining potential; it cannot guarantee against every form of abuse.
- Progress isn't kept between sessions.
- Sandbox lab instructions may be published as beta guidance after documentation review. They remain marked conceptual and not AWS-verified until they have been run end to end in the hosted sandbox.
- The AWS broker tables use provisioned capacity. DynamoDB's free allowance is account-wide and usage beyond that allowance is billed; sandbox compute, endpoints and logging remain separately billable.

## Amendment: existing Organizations

The sandbox can also run under an existing AWS Organization when it uses a dedicated `Sandbox` OU and newly created member accounts. Service control policies, StackSet deployments, cleanup enumeration, and broker role assumption must be scoped to that OU. The monthly budget action must filter to the sandbox account IDs, rather than total organization spend. Existing accounts must not be moved into the Sandbox OU or receive the sandbox roles. This lowers setup friction but shares the management account and consolidated billing with other Organization accounts; use a separate Organization when that shared boundary is not acceptable.

## Revisit when

Abuse reports arrive, monthly spend reaches the budget twice, or learners ask for services beyond ECS and Lambda.
