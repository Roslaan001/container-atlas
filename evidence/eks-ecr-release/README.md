# Evidence: immutable ECR releases to EKS Auto Mode

Run of [`labs/eks-ecr-release/lab-test.sh`](../../labs/eks-ecr-release/lab-test.sh) for
[`content/docs/eks/ecr-to-eks-release.mdx`](../../content/docs/eks/ecr-to-eks-release.mdx).

## AWS run — 2026-12-07, `eu-west-2`

- Prerequisite: Amazon EKS 1.37 with EKS Auto Mode and a `general-purpose` NodePool.
- Tools: AWS CLI 2.41.2, kubectl 1.37.0, Podman 6.2.1.
- Built and pushed two `linux/amd64` images to a private ECR repository with immutable `release-1` and `release-2` tags.
- Deployed each resolved image digest. A short-lived BusyBox Pod requested the ClusterIP Service and returned the expected release 1 and release 2 HTML. `kubectl rollout undo` restored release 1, which the probe verified again.
- The lab cleanup removed the namespace and ECR repository. `verify-cleanup.sh` confirmed both absent.
- The temporary prerequisite EKS cluster was cleaned up separately; its verifier confirmed the cluster, EC2 instances, load balancers, VPC, volumes, and network interfaces absent.

An initial attempt to verify responses with `kubectl port-forward` hit an API-server-to-node TLS internal error. The lab now verifies the same Service from inside the cluster with an ephemeral probe Pod, which completed successfully in the AWS run.
