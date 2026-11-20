# Beanstalk Standard: first environment (eu-west-2, 2026-11-20)

Evidence for `content/docs/elastic-beanstalk/standard-first-environment.mdx` and the incident
`content/docs/incidents/beanstalk-deploy-that-succeeded.mdx`, from `labs/beanstalk-standard-first-environment/lab-test.sh`
(AWS CLI 2.41.2, Podman 6.1.3, platform "64bit Amazon Linux 2023 v4.14.4 running Docker", two t3.micro instances).

## Runs
- `run1.log` (10:40–11:47 UTC): steps 1–7 completed. Step 8's Immutable deploy couldn't launch its test instance:
  the account's 8-vCPU limit (Running On-Demand Standard instances) was used by this environment's two t3.micro and
  the Beanstalk Cluster lab's two leftover nodes. No events for 47 minutes; ended with `abort-environment-update`.
  Cleanup then completed and verify-cleanup.sh passed.
- `run2.log` (12:13–13:05 UTC): every step, including cleanup; verify-cleanup.sh passed.

## Findings
- Environment Ready in about 3 minutes (187 s and 201 s). Everything Beanstalk creates is in `awseb-<env-id>-stack`.
  `DisableIMDSv1=true` gave a launch template and `HttpTokens: required`.
- HTTP on port 80 only; HTTPS didn't answer.
- Default deployment settings: DeploymentPolicy AllAtOnce, BatchSize 100, Timeout 600; rolling update Timeout PT30M.
- Healthy v2, All at once: about 19 s of 502s (8 failed requests in each run: 9/41 in run 1 including one at the
  moment the probe was stopped, 8/44 in run 2). Update reported complete 39 s after it started.
- Broken v3 (listens on 5000, not $PORT), All at once: "Environment update completed successfully" at 39 s, health
  Severe at 98 s, 92/98 (run 1) and 90/95 (run 2) requests failed, no rollback; environment stayed on v3, Red.
- Recovery to v2 with Immutable (run 2): 45/434 requests failed, all in the first 106 s while only the broken v3
  instances were in service; from the moment the first v2 instance passed the ALB health check, none failed.
  The update took about 15.5 minutes and ran four instances at its peak.
- Broken v3 with Immutable (run 2): the test instance never passed its health check; Beanstalk aborted after
  13 m 54 s and terminated it. 0/470 requests failed; environment stayed on v2. Health showed 22–40 % 5xx during the
  wait, which were the load balancer's health check requests to the broken instance.
- Terminate: about 2.5 minutes (149 s and 146 s); nothing left afterwards.
