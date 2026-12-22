# Evidence: EKS HPA autoscaling practice

Run of [`content/docs/practices/eks-hpa-autoscaling.md`](../../content/docs/practices/eks-hpa-autoscaling.md).

## AWS run — 2026-12-22, `eu-west-2`

- EKS server 1.37.1 with EKS Auto Mode and `kubectl` client v1.37.0; the client and server minor versions matched.
- Auto Mode provisioned two `c6g.large` system nodes and one `c6a.large` general-purpose node. The application ran on the general-purpose node.
- AWS-managed Metrics Server add-on `v0.9.2-eksbuild.1`. It initially reported insufficient replicas while the new cluster had no nodes; after Auto Mode created system nodes, `kubectl top nodes` returned metrics and the HPA had a numeric CPU value.
- The HPA target was 50% of a 200m CPU request, with minimum 1 and maximum 3 replicas. Before load, the metric was `0%/50%` and one replica was ready.
- The finite BusyBox load Pod completed all 300 sequential requests. The observed CPU metric rose to 134%, then 249% of target; HPA increased desired replicas from 1 to 3. After load, the metric returned to 0%, and HPA scaled from 3 replicas back to 1 after the default stabilization window.
- The workload's resolved image ID was `registry.k8s.io/hpa-example@sha256:581697a37f0e136db86d6b30392f0db40ce99c8248a7044c770012f4e8491544`. The load-generator image ID was `docker.io/library/busybox@sha256:73aaf090f3d85aa34ee199857f03fa3a95c8ede2ffd4cc2cdb5b94e566b11662`.
- All three HPA replicas fit on the already-running general-purpose node; the request burst did not trigger another node. After HPA scale-in, Auto Mode removed one idle system node; the final node set contained one `c6g.large` system node and one `c6a.large` general-purpose node. This separates HPA replica scaling from node consolidation.
- Cleanup deleted the `atlas-hpa-practice` namespace, then the temporary EKS cluster and its isolated CloudFormation VPC stack. A final EKS cluster list in `eu-west-2` was empty, and the VPC stack no longer existed.

## Defects found

The published patch initially targeted a container named `php-apache`. `kubectl create deployment` generated the container name `hpa-example` from the image, so the API rejected the patch because the merged container had no image. The corrected patch targets `hpa-example`.

The documented `kubectl wait --for=condition=Complete pod/...` waited on a condition that a Pod does not expose. Waiting on `.status.phase=Succeeded` returned immediately for the completed load Pod.

The short synthetic load is not evidence of production capacity, service latency, or node autoscaling under resource pressure.
