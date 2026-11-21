# Evidence: EKS on Fargate sizing, and probes (second run)

Measurements for [`content/docs/fargate/task-sizes-and-limits.md`](../../content/docs/fargate/task-sizes-and-limits.md)
("On EKS, Fargate picks the size for you") and [`content/docs/practices/eks-probes.md`](../../content/docs/practices/eks-probes.md).

`reproduce.sh` creates `stack.yaml` (a VPC with private subnets and a NAT gateway, an EKS Auto Mode cluster and a
Fargate pod execution role), adds a Fargate profile for one namespace, runs Pods with different requests and reads
each Pod's `CapacityProvisioned` annotation, then runs the five probe Deployments from `../eks/manifests-round2.yaml`
on Auto Mode for five minutes, and deletes everything. About US$0.40.

`run-2026-11-21.log` (account ID masked):
- **Sizing:** only the Pod without requests ran (0.25vCPU 0.5GB). The other Pod names contained capital letters
  (`r250m-256Mi`), which Kubernetes rejects; the script was fixed afterwards. During the probe test, the Pods were
  re-created by hand in the same cluster with valid names; `sizes-retry-2026-11-21.txt` has the result for six of
  them, each matching "requests + 256 MB, rounded up to a Fargate size". The seventh, 4 vCPU / 30 GiB, wasn't in the
  listing and its events were gone by the time the cleanup had deleted the namespace, so its result is unknown.
- **Probes:** identical to the first run on 2026-11-19: readiness on a wrong path never ready with 0 restarts;
  liveness on a wrong path 5 restarts (exit 137); a 60-second start with only a liveness probe 5 restarts and never
  ready; the same with a startup probe ready with 0 restarts.
- **Cleanup:** the Fargate profile and stack were deleted; no cluster, instances, NAT gateway or VPC were left.
