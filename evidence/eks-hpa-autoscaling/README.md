# Evidence: EKS HPA autoscaling practice

Run of [`content/docs/practices/eks-hpa-autoscaling.md`](../../content/docs/practices/eks-hpa-autoscaling.md).

## AWS run — 2026-12-21, `eu-west-2`

- EKS 1.35.9 with EKS Auto Mode; the temporary cluster used `c6g.large` system nodes and one `c6a.large` general-purpose node.
- AWS-managed Metrics Server add-on `v0.9.2-eksbuild.1`. It initially reported insufficient replicas while the new cluster had no nodes; after Auto Mode created system nodes, `kubectl top nodes` returned metrics and the HPA had a numeric CPU value.
- `kubectl` client v1.37.0. It worked for this run but is two minor versions ahead of Kubernetes 1.35, outside the supported version-skew window. A clean rerun should use v1.34, 1.35 or 1.36.
- The HPA target was 50% of a 200m CPU request, with minimum 1 and maximum 3 replicas. Before load, the metric was `0%/50%` and one replica was ready.
- The finite BusyBox load Pod completed all 300 sequential requests. The observed CPU metric rose to 183%, then 220% of target; HPA increased desired replicas to 3. After load, the metric returned to 0%, and HPA scaled from 3 replicas back to 1 after the default stabilization window.
- The workload's resolved image ID was `registry.k8s.io/hpa-example@sha256:581697a37f0e136db86d6b30392f0db40ce99c8248a7044c770012f4e8491544`. The load-generator image ID was `docker.io/library/busybox@sha256:73aaf090f3d85aa34ee199857f03fa3a95c8ede2ffd4cc2cdb5b94e566b11662`.
- Auto Mode first created a general-purpose node to schedule the application. All three HPA replicas then fit on that existing node; the request burst did not trigger another node. This run therefore shows pod scaling and existing capacity, not node scale-out under pressure.
- Cleanup deleted the `atlas-hpa-practice` namespace, then the temporary EKS cluster and its isolated CloudFormation VPC stack. A final EKS cluster list in `eu-west-2` was empty, and the VPC stack no longer existed.

## Defects found

The published patch initially targeted a container named `php-apache`. `kubectl create deployment` generated the container name `hpa-example` from the image, so the API rejected the patch because the merged container had no image. The corrected patch targets `hpa-example`.

The documented `kubectl wait --for=condition=Complete pod/...` waited on a condition that a Pod does not expose. Waiting on `.status.phase=Succeeded` returned immediately for the completed load Pod.

The practice remains draft until the corrected instructions are rerun with a supported `kubectl` version. The short synthetic load is not evidence of production capacity, service latency, or node autoscaling under resource pressure.
