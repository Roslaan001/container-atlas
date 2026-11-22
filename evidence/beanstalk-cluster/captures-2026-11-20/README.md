# Beanstalk Cluster: first environment (eu-west-2, 2026-11-20)

Evidence for `content/docs/elastic-beanstalk/cluster-first-environment.mdx`, from `labs/beanstalk-cluster-first-environment/lab-test.sh`
run with AWS CLI 2.41.2 and Podman 6.1.3.

## How the run went
- `run-part1.log`: steps 1–3. Images were built and pushed, and the environment was created at 08:09:04 UTC.
  The script then stopped on two of its own bugs: Podman reused the v1 build for v2 and v3, and `--output text`
  can't print the nested `Tier` field. The environment kept launching. v2 and v3 were rebuilt with `--no-cache`
  and re-registered by hand (the commands are in the session notes), and both bugs are fixed in the script.
- `run-part2.log`: waits for the environment, then `START_AT=4`, covering steps 4–9 and cleanup phase 1.
- `deployment-logs/`: the six deployment-log zips Beanstalk uploaded to its S3 bucket, one for each create, update
  and terminate. Each zip holds Kubernetes events and per-pod events and logs.
- `after-terminate.log`: what kept running between termination and Beanstalk deleting its cluster, sampled every
  10 minutes.

## Findings (all observed, with times in UTC)
- Creation took about 14.5 minutes to "Deployment passed health checks". `create-environment` was called at
  08:09:04, the cluster stack `beanstalk-cluster-446fae32-…` was created at 08:09:47, the cluster was assigned at
  08:21:01 (11 m 57 s after createEnvironment), the load balancer was ready at about 08:23, and the environment was
  Ready at about 08:24 (derived from the run log's elapsed times). The cluster runs EKS 1.36 with Auto Mode node
  pools `system` and `general-purpose`.
- For comparison, from the event history of earlier Cluster environments in the same account: Test-app-env
  (2026-11-09, AWS sample image) cluster 10 m 17 s, healthy 12 m 19 s; Flask-test-two-env (2026-11-03) cluster
  10 m 11 s. AWS says about 10 minutes for the cluster, and 15 to 20 minutes for a first environment.
- Cluster stack timings, from each stack's CloudFormation events (kept 90 days after deletion), measured from the
  stack's creation: EKS cluster resource CREATE_COMPLETE / stack CREATE_COMPLETE = 8 m 12 s / 8 m 58 s (2026-11-03
  22:10), 8 m 09 s / 8 m 56 s (2026-11-09), 9 m 11 s / 9 m 57 s (this run). Other builds' EKS cluster resources took
  8 m 09 s, 9 m 11 s and 10 m 11 s. Beanstalk polls the stack about every two minutes, so it noticed completion
  1–1.3 minutes later in these runs.
- The three-hour cluster deletion matches earlier environments in the account: Test-app-env was terminated at
  2026-11-09 16:59:50 and its cluster stack was deleted at 20:00:23 (3 h 0 m 33 s); Flask-test-env was terminated
  at 2026-11-03 21:03:10 and its cluster stack was deleted at 2026-11-04 00:03:36 (3 h 0 m 26 s).
- Nodes: two `c6a.large` (x86_64) ran the app's pods, and a `c6g.large` (arm64) ran no app pods. A third node was
  added during the v2 rollout.
- HTTPS only: `http://<cname>/` didn't answer.
- v2 rolling deploy (default RollingUpdate, max-surge 1, max-unavailable 0, probes off): Ready after about 75 s.
  v1 and v2 were both served for about a minute, and 1 of 47 requests got no response within 5 s (at 128 s, after
  Beanstalk reported completion).
- v3 (listens on port 5000 instead of $PORT), probes off: the first v3 pod never passed the ALB health check, and the
  rollout never went past it. At 08:35:53 EKS Auto Mode consolidation evicted a v3 pod and a serving v2 pod
  ("Evicted pod: Underutilized") and recreated them. Beanstalk's PodDisruptionBudget `pdb-atlas-lab-ebc-orders`
  exists. After 729 s Beanstalk logged "Timed out after 12m0s waiting on: …", then "Deployment failed, pending
  rollback", then rolled back to v2. Result: 290 requests, 0 failures, version label back to v2.
- v2 with `aws:elasticbeanstalk:eks:environment:readiness-probe enabled=true, period-seconds=5`: Ready after
  100 s, with 55 requests and 0 failures. Each new pod failed its first readiness check ("connection refused")
  before it started listening.
- v3 with the readiness probe on: the probe failed at 63 s. After 650 s Beanstalk logged "Application failed to start
  within the expected time: ReplicaSet … has timed out progressing", then rolled back to v2. Result: 252 requests,
  0 failures.
- After termination: the cluster stack was deleted at 12:03:53 UTC (3 h 0 m 50 s after termination at 09:03:03), and
  the two nodes (c6a.large and c6g.large) ran until then, about 3.1 h at about US$0.32/h, roughly US$1.00. Run 1's
  cleanup then deleted the lab stack, and verify-cleanup.sh reported "Everything from the lab is gone." Sampling
  missed 09:07–10:00 UTC (no network on this machine); every sample before and after shows the same two nodes.
- Terminate: 95 s to Terminated. The load balancer and ACM certificate were gone straight away. Two nodes
  (`c6a.large`, and a `c6g.large` launched at 09:01 during termination) were still running afterwards; see
  `after-terminate.log`.

## Not established
- Why Auto Mode added an arm64 node, and what runs on it (we can't use kubectl on a Beanstalk-operated cluster).
- The unit of `ApplicationMetrics.Latency` in `describe-environment-health`.
- Whether the single dropped request in the v2 deploy had a single cause; one failure in 47 is too small a sample.

## Creation timings from runs 3 and 4 (read 2026-11-22)

From the cluster stacks' CloudFormation events (kept after deletion) and the environments' Beanstalk events:

| Run | `createEnvironment is starting` | Cluster stack created → CREATE_COMPLETE | Cluster assignment completed | Deployment passed health checks |
|---|---|---|---|---|
| 3 (env `e-gpypd3uvxv`) | 2026-11-21 20:09:30 | 20:10:14 → 20:20:10 (9 m 56 s; EKS cluster resource 9 m 10 s) | 20:21:41 (11 m 27 s after the stack was created) | 20:23:43 (14 m 13 s after createEnvironment) |
| 4 (env `e-axgkgtpmtt`) | 2026-11-22 06:08:54 | 06:09:05 → 06:20:00 (10 m 55 s; EKS cluster resource 10 m 10 s) | 06:21:14 (12 m 9 s after the stack was created) | 06:23:14 (14 m 21 s after createEnvironment) |

Run 2's log can't be used for timing: its event watcher printed nothing between 56 s and 1,620 s and then every
event at once, so the times it shows are when the events were printed, not when they happened.
