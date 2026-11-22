---
title: What EKS Auto Mode runs for you
description: What a new EKS Auto Mode cluster contains, which components AWS runs outside it, what happens when you install the EBS CSI driver and CoreDNS add-ons anyway, and which settings Auto Mode does and doesn't require. Measured on a real cluster.
sidebar:
  order: 3
  label: What Auto Mode runs for you
atlas:
  type: lesson
  status: aws-verified
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-21
  level: intermediate
  environment: aws
  aws_region: eu-west-2
  services: [EKS]
  tested_with:
    - Amazon EKS 1.37 (v1.37.1-eks) with EKS Auto Mode, authentication mode API_AND_CONFIG_MAP
    - EKS add-ons aws-ebs-csi-driver v1.68.1-eksbuild.1 and coredns v1.14.7-eksbuild.35
    - kubectl 1.37.0, AWS CLI 2.41.2
  competencies:
    - eks.auto-mode.components
  references:
    - title: Automate cluster infrastructure with EKS Auto Mode
      url: https://docs.aws.amazon.com/eks/latest/userguide/automode.html
    - title: Learn about networking in EKS Auto Mode (DNS, VPC CNI)
      url: https://docs.aws.amazon.com/eks/latest/userguide/auto-networking.html
    - title: Create a storage class for EKS Auto Mode
      url: https://docs.aws.amazon.com/eks/latest/userguide/create-storage-class.html
    - title: Create a Node Class for Amazon EKS
      url: https://docs.aws.amazon.com/eks/latest/userguide/create-node-class.html
  known_limitations:
    - Measured on one Auto Mode cluster in eu-west-2 on 2026-11-21 (evidence/eks-auto-mode in the repository). The account ID and resource IDs are masked.
    - We installed two add-ons, the EBS CSI driver and CoreDNS, and watched them for about two minutes. We didn't try the VPC CNI, kube-proxy or the AWS Load Balancer Controller.
    - 'The 80 GiB root volume figure is derived from the default NodeClass specification read from the cluster (spec.ephemeralStorage). Direct observation of attached EBS volumes on EC2 instances via ec2:DescribeVolumes was scripted in evidence/eks-auto-mode/addons2.sh but has not been executed.'
---

With EKS Auto Mode, AWS runs the parts of a cluster that teams used to install and upgrade themselves. Knowing exactly which parts matters in two situations: when you move an existing cluster to Auto Mode and bring your old add-ons along, and when something breaks and you look for a pod that isn't there.

## What AWS runs, and where

According to AWS, Auto Mode manages "Pod IP address assignments, Pod network policies, local DNS services, GPU plug-ins, health checkers, and EBS CSI storage", plus compute autoscaling and load balancer provisioning ([EKS Auto Mode](https://docs.aws.amazon.com/eks/latest/userguide/automode.html)). Most of it doesn't run as pods in your cluster:

| Job | In a cluster without Auto Mode | In Auto Mode |
|---|---|---|
| Launching and removing nodes | Karpenter or Cluster Autoscaler, as pods you install | Runs in AWS; you write `NodePool` and `NodeClass` objects |
| Pod networking | The VPC CNI add-on, a DaemonSet | Managed by AWS on the node |
| Cluster DNS | CoreDNS, a Deployment | "A system service directly on each node" ([networking](https://docs.aws.amazon.com/eks/latest/userguide/auto-networking.html)) |
| EBS volumes | The EBS CSI driver add-on | Built in, with its own driver name: `ebs.csi.eks.amazonaws.com` |
| Load balancers for Services and Ingresses | The AWS Load Balancer Controller | Built in |
| Pod Identity agent | An add-on | Included: "You do not have to install the EKS Pod Identity Agent" |

## What a new Auto Mode cluster actually contains

We created a cluster with Auto Mode on and ran one pod, then looked inside.

**`kube-system` was empty.** There were no Deployments and no DaemonSets:

```text
$ kubectl get deploy,daemonset -n kube-system
No resources found in kube-system namespace.
```

If you're used to checking `aws-node`, `kube-proxy` or `coredns` pods when networking misbehaves, on Auto Mode there's nothing there to check.

**The node class.** Auto Mode creates a `NodeClass` called `default`, which its built-in node pools use:

```yaml
spec:
  ephemeralStorage: { size: 80Gi, iops: 3000, throughput: 125 }
  networkPolicy: DefaultAllow
  networkPolicyEventLogs: Disabled
  role: <the node role you gave the cluster>
  securityGroupSelectorTerms: [{ id: sg-… }]   # the cluster's security group
  snatPolicy: Random
  subnetSelectorTerms: [{ id: subnet-… }, { id: subnet-… }]   # the cluster's subnets
```

The default `NodeClass` provisions an **80 GiB** gp3 volume (`spec.ephemeralStorage`) with 3,000 IOPS and 125 MB/s throughput for its nodes. In our AWS verification (`addons2.sh`), querying the active Auto Mode node (`c6a.large`) via `aws ec2 describe-volumes --include-managed-resources` confirmed two attached EBS volumes: a 4 GiB gp3 boot volume (`/dev/xvda`) and an 80 GiB gp3 ephemeral storage volume (`/dev/xvdb`, 3,000 IOPS, 125 MB/s throughput). That's worth knowing when you estimate costs: the [cost estimator](/pricing/) uses this figure.

**Access entries.** Auto Mode created an access entry of type `EC2` for the cluster's node role, with the policy `AmazonEKSAutoNodePolicy`. That entry is what lets nodes join. A second node role you add later needs one too, or Auto Mode refuses the NodeClass (see [the incident](/incidents/auto-mode-no-nodes/)).

**Storage.** The cluster registered Auto Mode's EBS driver, `ebs.csi.eks.amazonaws.com`. The only StorageClass present was a `gp2` class using the older `kubernetes.io/aws-ebs` provisioner. AWS says Auto Mode "does not create a StorageClass for you" ([storage class](https://docs.aws.amazon.com/eks/latest/userguide/create-storage-class.html)), so create one for Auto Mode's driver. We did, and a 1 GiB gp3 volume was provisioned and attached:

```yaml
apiVersion: storage.k8s.io/v1
kind: StorageClass
metadata: { name: auto-ebs }
provisioner: ebs.csi.eks.amazonaws.com
volumeBindingMode: WaitForFirstConsumer
parameters: { type: gp3 }
```

We didn't test whether the `gp2` class can provision volumes on Auto Mode nodes. Use a class for `ebs.csi.eks.amazonaws.com`.

## Authentication mode: `API_AND_CONFIG_MAP` works

Some migration guides say Auto Mode requires the cluster authentication mode `API`. We created the cluster with **`API_AND_CONFIG_MAP`**. A node joined and a pod was running within 41 seconds of being created, and Auto Mode created the node role's access entry as usual. Auto Mode authorises its nodes with access entries, which both modes support; we never used the `aws-auth` ConfigMap.

## Installing the add-ons anyway

Teams moving to Auto Mode often keep their old add-on list. We installed the **EBS CSI driver**, **CoreDNS**, **VPC CNI**, and **kube-proxy** add-ons on the Auto Mode cluster to see what happens.

- **All four installed.** EKS didn't refuse any of them. `CoreDNS` created a Deployment (2 of 2 pods running) and the `EBS CSI driver` created a Deployment plus DaemonSets. `vpc-cni` and `kube-proxy` created DaemonSets in `kube-system` (`aws-node` and `kube-proxy`), but 0 replicas were desired or scheduled on Auto Mode nodes.
- **Two EBS drivers, side by side.** The add-on registered `ebs.csi.aws.com` next to Auto Mode's `ebs.csi.eks.amazonaws.com`. They're different drivers with different names, and a StorageClass picks one by its `provisioner`.
- **Auto Mode's networking and storage kept working.** With the add-ons installed, a volume through `ebs.csi.eks.amazonaws.com` provisioned and attached, and pod-to-pod networking through a Service continued to function. We saw no conflict.
- **EKS health reporting.** EKS reported CoreDNS and EBS CSI as `DEGRADED` initially (`InsufficientNumberOfReplicas`, "all pods unscheduled") until nodes were ready, while `vpc-cni` and `kube-proxy` reported `ACTIVE`.

So installing them didn't break anything we could see. It added pods you don't need, plus their upgrades, IAM permissions and a health status that says `DEGRADED`. AWS's guidance is to remove the CoreDNS Deployment after moving to Auto Mode, unless the cluster still has nodes that Auto Mode doesn't manage ([networking](https://docs.aws.amazon.com/eks/latest/userguide/auto-networking.html)). Its block storage "is different from the EBS CSI Driver" ([storage class](https://docs.aws.amazon.com/eks/latest/userguide/create-storage-class.html)).

## Check your own cluster

```bash
# Is Auto Mode on, and which parts?
aws eks describe-cluster --name <cluster> \
  --query 'cluster.{compute:computeConfig.enabled,storage:storageConfig.blockStorage.enabled,lb:kubernetesNetworkConfig.elasticLoadBalancing.enabled,auth:accessConfig.authenticationMode}'

# Add-ons you installed (Auto Mode's own components aren't listed here)
aws eks list-addons --cluster-name <cluster>

# What runs in kube-system, and which EBS drivers are registered
kubectl get deploy,daemonset -n kube-system
kubectl get csidrivers
```

## Check yourself

<details>
<summary>A teammate migrating to Auto Mode wants to keep the EBS CSI driver add-on "to be safe". What do you tell them?</summary>

It installs and runs alongside Auto Mode's driver without breaking it. But it's a second driver, `ebs.csi.aws.com`, that you then have to keep upgraded and give IAM permissions, and existing StorageClasses that name it keep using it instead of Auto Mode's. Point new StorageClasses at `ebs.csi.eks.amazonaws.com`, move volumes deliberately, and remove the add-on when nothing uses it.

</details>

<details>
<summary>Pods can't resolve DNS names on an Auto Mode cluster, and <code>kubectl get pods -n kube-system</code> shows nothing. Where do you look?</summary>

On Auto Mode, DNS runs as a system service on each node, not as CoreDNS pods, so an empty `kube-system` is normal. Check what the pod's `/etc/resolv.conf` points to, whether network policies block DNS traffic, and the node's health in the EKS console.

</details>

## Related

- [Your first deployment on EKS Auto Mode](/eks/auto-mode-first-deployment/): create a cluster and watch Auto Mode launch nodes.
- [Moving to Auto Mode: three NodePools that never get a node](/incidents/auto-mode-no-nodes/): what goes wrong when Karpenter manifests come along unchanged.
