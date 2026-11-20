# Beanstalk Cluster lab, second run (eu-west-2, 2026-11-20)

The fixed `labs/beanstalk-cluster-first-environment/lab-test.sh`, run from start to finish from 13:06 to 18:36 UTC,
including the three-hour wait for Beanstalk to delete its cluster; `verify-cleanup.sh` reported "Everything from the
lab is gone." AWS CLI 2.41.2. The account ID is masked in `run.log`.

- `run.log`: the full output. The waiter's status calls hung for about 13 minutes during environment creation (a
  network problem on the test machine), so the elapsed times printed around step 3 are wrong; the cluster stack's
  own events show the cluster complete 9 m 56 s after it started and the deployment healthy at 13:21:52 UTC, about
  14 minutes after `create-environment`. `wait-env.sh` now has connect and read timeouts.
- `deployment-logs/`: the six deployment-log zips (Kubernetes events and per-pod events and logs).

Results: v2 rolling deploy 0/54 failed requests; broken v3 rolled back after 734 s with no request answered by v3, but
about 28 s of timeouts at 13:45:13–13:45:41 UTC after EKS Auto Mode evicted a serving v2 pod at 13:44:53 (the basis of
the incident "Twenty-eight seconds nobody deployed"), plus a 10 s burst at 13:49 with no matching cluster event; v2
with a readiness probe 0/67; broken v3 with the probe rolled back after 745 s, 1/323 failed (14:01:23, no matching
cluster event). During cleanup, one check couldn't reach AWS; cleanup kept waiting instead of deleting the stack.
