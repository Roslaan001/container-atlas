# 0002: Never connect to learners' AWS accounts from a hosted service

- **Status:** Accepted
- **Date:** 2026-11-19

## Context

Two features seem to need access to a learner's AWS account:

1. **Lab verification:** checking that the learner built what the lab asked for.
2. **Best-practice assessment:** checking an existing ECS or EKS environment against best practices.

The common SaaS pattern is to ask the user to create a cross-account IAM role that a hosted service assumes. We considered:

| Option | Problem |
|---|---|
| A. Hosted service assumes a cross-account role | Requires a backend, authentication, secret handling and incident response. A project holding access to thousands of AWS accounts is a high-value target, and a single bug becomes everyone's breach. |
| B. Learner pastes credentials into the website | Teaches exactly the habit our security content tells people to avoid. Never acceptable. |
| C. Local CLI using the learner's own credentials | Credentials never leave the learner's machine. Needs an install. |
| D. Commands the learner runs in AWS CloudShell | No install, already authenticated, runs in the learner's own account. Limited to what a script can do. |
| E. Point to existing assessment tools | AWS Security Hub (ECS and EKS controls), EKS cluster insights, AWS Trusted Advisor, Prowler, kube-bench and Kubescape already do this, and are maintained by others. |

## Decision

- **No hosted component will ever hold or assume credentials for a learner's account.**
- **Lab verification** uses read-only AWS API calls made from the learner's own machine or CloudShell: first as documented AWS CLI commands, later through the `atlas` CLI if the labs justify it.
- **Best-practice assessment** is not something we build. Practice pages explain each practice and show how to check it with existing tools (option E), plus small read-only commands where no tool covers it.

## Consequences

- No credential-related liability, no backend, nothing to breach.
- Learners must have AWS CLI access (or use CloudShell) to verify AWS labs. This is a skill we want them to have anyway.
- We cannot show a dashboard of a learner's account. That is the job of the tools in option E, and teaching learners to use them is more useful than replacing them.
