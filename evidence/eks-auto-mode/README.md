# Evidence: EKS Auto Mode components, NodePools and access entries

Measurements for [`content/docs/eks/auto-mode-components.md`](../../content/docs/eks/auto-mode-components.md) and
[`content/docs/incidents/auto-mode-no-nodes.mdx`](../../content/docs/incidents/auto-mode-no-nodes.mdx).

`reproduce.sh` creates `stack.yaml` (a VPC, an EKS Auto Mode cluster with authentication mode `API_AND_CONFIG_MAP`,
and a second node role with no access entry), runs four tests, then deletes everything and checks that no cluster,
instances, volumes or VPC are left. Cost: about US$0.50 for the 45-minute run plus the time to delete the stack.

| Test | What it does | Result on 2026-11-21 |
|---|---|---|
| 1 | Runs a pod on the built-in `general-purpose` pool | A node joined and the pod ran within 41 s. Auto Mode created an `EC2` access entry with `AmazonEKSAutoNodePolicy` for the node role. `kube-system` held no Deployments or DaemonSets. The default NodeClass specifies an 80 GiB root volume (`spec.ephemeralStorage: { size: 80Gi, iops: 3000, throughput: 125 }`). |
| 2a | Applies a Karpenter `EC2NodeClass` (`karpenter.k8s.aws/v1`) | Refused: `no matches for kind "EC2NodeClass"` |
| 2b | NodePool requiring `karpenter.k8s.aws/instance-family` | Accepted by the API, then `ValidationSucceeded=False`, reason `NodePoolValidationFailed`; no node, pod Pending |
| 2c | The same NodePool with `eks.amazonaws.com/instance-family` | An m7g.large node and a running pod within 37 s |
| 3 | NodeClass whose role has no access entry | `InstanceProfileReady=False`, reason `UnauthorizedNodeRole`; no NodeClaim and no EC2 instance in the 26 minutes before the access entry was added |
| 3b | Adds the `EC2` access entry and `AmazonEKSAutoNodePolicy` | Pod running on a new m6g.large node 67 s later |
| 4 | Installs the `aws-ebs-csi-driver` and `coredns` add-ons | Both installed; EKS reported them `DEGRADED`. CoreDNS ran 2/2. `ebs.csi.aws.com` registered next to Auto Mode's `ebs.csi.eks.amazonaws.com`, and a volume through Auto Mode's driver still provisioned and attached. |

`run-2026-11-21.log` is the output, with the account ID and the IAM user name masked. Pending pods for tests 2b and 3 show the same
`FailedScheduling … incompatible requirements, key karpenter.sh/nodepool` event: only the NodePool and NodeClass
conditions tell the causes apart.

`addons2.sh` is a companion script executed on AWS on 2026-11-22 (`run-addons2-2026-11-22.log`). It verified that Auto Mode nodes attach an 80 GiB gp3 volume (`/dev/xvdb`, 3,000 IOPS, 125 MB/s throughput) alongside the 4 GiB boot volume (`/dev/xvda`), discovered that querying volumes on Auto Mode nodes requires `--include-managed-resources`, and confirmed that `vpc-cni` and `kube-proxy` add-ons install with status `ACTIVE` while scheduling 0 pods on Auto Mode managed nodes without disrupting networking. All resources were completely cleaned up.

If the script is interrupted, delete the CloudFormation stack `atlas-auto-evidence` (EKS terminates Auto Mode
instances with the cluster), then check for instances and volumes tagged `eks:eks-cluster-name=atlas-auto-evidence`.
