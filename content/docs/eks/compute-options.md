---
title: Choose an EKS compute model and size Pods
description: Compare EKS Auto Mode, managed and self-managed EC2 nodes, Fargate, and Hybrid Nodes, then inspect how Pod requests map to capacity on each.
sidebar:
  order: 1
  label: Compute models and sizing
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: intermediate
  environment: conceptual
  services: [EKS, Fargate]
  competencies:
    - eks.resources.requests-limits
  references:
    - title: Manage compute resources by using nodes
      url: https://docs.aws.amazon.com/eks/latest/userguide/eks-compute.html
    - title: Simplify node lifecycle with managed node groups
      url: https://docs.aws.amazon.com/eks/latest/userguide/managed-node-groups.html
    - title: Simplify compute management with AWS Fargate
      url: https://docs.aws.amazon.com/eks/latest/userguide/fargate.html
    - title: Understand Fargate Pod configuration details
      url: https://docs.aws.amazon.com/eks/latest/userguide/fargate-pod-configuration.html
    - title: Automate cluster infrastructure with EKS Auto Mode
      url: https://docs.aws.amazon.com/eks/latest/userguide/automode.html
    - title: Maintain nodes yourself with self-managed nodes
      url: https://docs.aws.amazon.com/eks/latest/userguide/worker.html
    - title: Amazon EKS Hybrid Nodes overview
      url: https://docs.aws.amazon.com/eks/latest/userguide/hybrid-nodes-overview.html
  known_limitations:
    - This comparison guide and its read-only inspection commands were reviewed against AWS documentation rather than executed in a live EKS cluster.
    - AWS compute options and available instance shapes vary by Region and change over time. Check the linked AWS documentation and pricing pages before deployment.
---

EKS does not require one compute model for every workload. A cluster can run a mix of Auto Mode nodes, managed node groups, self-managed nodes, Fargate Pods, and Hybrid Nodes. The right choice depends on how much infrastructure you want AWS to operate, whether a workload needs direct node control, and how its resource requests translate into cost.

## Compare the compute options

| Compute model | Who provisions and operates capacity? | How Pod requests affect sizing | Use it when |
|---|---|---|---|
| **EKS Auto Mode** | EKS provisions, patches, and replaces managed EC2 instances from NodePools and NodeClasses. | Pending Pods' CPU, memory, architecture, and placement requirements guide instance selection. NodePool limits and requirements constrain the choices. Auto Mode adds a service fee to the underlying EC2 and storage charges. | You want AWS to operate the node lifecycle and prefer capacity that responds to workloads. |
| **Managed node groups** | EKS manages an EC2 Auto Scaling group, node creation, updates, and draining. You select instance types, subnets, scaling bounds, and any launch template. | Requests schedule Pods onto the node group's allocatable CPU and memory. You size and scale the group to leave headroom for system Pods, rollout surges, and disruption. There is no separate EKS managed-node-group fee; the EC2 and related resources are billed. | You want EC2-backed nodes and a managed update lifecycle, while retaining control of instance families and group scaling. |
| **Self-managed nodes** | You provision and maintain the EC2 instances, Auto Scaling group, AMI lifecycle, bootstrap, and node registration. | Requests consume allocatable resources on the nodes you provide. You own the scaling mechanism and must keep enough compatible capacity for pending Pods. | You need node lifecycle or AMI control beyond managed node groups and accept the added operational work. |
| **EKS Fargate** | AWS provisions one isolated Fargate compute environment per matching Pod; there are no EC2 nodes for you to operate. | Requests determine a supported Fargate CPU and memory shape. All containers in a Pod must have requests equal to limits. Fargate adds 256 MiB for Kubernetes components when selecting the memory shape; inspect `CapacityProvisioned` to see the provisioned size. | You want per-Pod isolation and do not need DaemonSets, privileged containers, GPU/Arm capacity, or node-level access. |
| **EKS Hybrid Nodes** | You operate the on-premises or edge hosts and connect them as nodes to an EKS control plane. | Requests schedule against the registered host capacity. You operate the host lifecycle and connectivity to AWS. | Workloads must run on existing on-premises or edge infrastructure while using an EKS control plane. |

These models can coexist in one cluster, but a Pod still needs to match the capacity it can actually use. A `nodeSelector`, affinity rule, architecture requirement, Fargate profile selector, or taint can make otherwise available capacity ineligible.

## Size requests before you choose a node shape

For a Deployment with three replicas and one application container per Pod, start with measured requests. If each Pod requests `250m` CPU and `256Mi` memory, the application requests at least `750m` CPU and `768Mi` memory in total. Add requests for sidecars and account for system and rollout headroom. This is a scheduling floor, not a recommendation to set limits equal to requests on every compute model.

On EC2-backed capacity, compare aggregate requests with **allocatable** resources rather than the instance's advertised vCPU and memory. The operating system, kubelet, networking, and other DaemonSets consume part of the machine. Leave room for `maxSurge` during deployments and for Pods that must move during a node update or disruption.

On Fargate, each matching Pod gets its own provisioned shape. The request determines the billable shape after AWS rounds it up to a supported CPU and memory combination, and the 256 MiB Kubernetes reservation can move a Pod into a larger shape. Since requests must equal limits, choose them carefully and inspect the `CapacityProvisioned` annotation rather than inferring the task size from `kubectl get nodes`.

## Inspect the capacity in your cluster

These commands read an existing cluster and do not create resources. Replace the values with your cluster, namespace, and Deployment:

```bash
CLUSTER=my-cluster
NAMESPACE=default

# Pod placement, current requests, and Fargate's provisioned shape annotation
kubectl get pods -n "$NAMESPACE" -l app=my-app -o wide
kubectl get pods -n "$NAMESPACE" -l app=my-app \
  -o custom-columns='POD:.metadata.name,NODE:.spec.nodeName,REQUESTS:.spec.containers[*].resources.requests,LIMITS:.spec.containers[*].resources.limits,CAPACITY:.metadata.annotations.CapacityProvisioned'

# Requests and allocatable capacity for EC2-backed nodes
kubectl describe nodes

# The managed node groups and their EC2 sizing / scaling bounds
aws eks list-nodegroups --cluster-name "$CLUSTER"
aws eks describe-nodegroup --cluster-name "$CLUSTER" --nodegroup-name my-node-group \
  --query 'nodegroup.{instanceTypes:instanceTypes,capacityType:capacityType,scaling:scalingConfig,subnets:subnets}'

# EKS Fargate profiles
aws eks list-fargate-profiles --cluster-name "$CLUSTER"

# Why a Pod is Pending or which node it was placed on
kubectl describe pod -n "$NAMESPACE" -l app=my-app
```

`kubectl describe nodes` shows the request totals and allocatable capacity for EC2 nodes. Fargate Pods do not share an EC2 node with other Pods; read their `CapacityProvisioned` annotation. For Auto Mode, inspect the NodePool requirements and limits as well as the nodes that were provisioned. For self-managed or Hybrid Nodes, include the host group and its maintenance process in the capacity plan.

## Practice: plan the same workload three ways

Use the same three-replica Deployment and measured requests to fill in this table before deploying:

| Question | Auto Mode | Managed node group | Fargate profile |
|---|---|---|---|
| Which AWS object or profile selects the capacity? | NodePool and NodeClass | Managed node group | Fargate profile selectors |
| Who chooses or maintains the machine image? | AWS | You choose the supported launch configuration; EKS applies managed updates | AWS |
| Where do you check provisioned capacity? | Node and NodePool / NodeClaim state | Node allocatable resources and node group scaling | Pod `CapacityProvisioned` annotation |
| Which request change can increase cost? | A request that needs a larger or additional EC2 instance | A request that requires more nodes or a larger instance type | A request that rounds the Pod up to the next Fargate shape |

Then compare the observed placement and request totals with the plan. If the Pod stays `Pending`, inspect events and determine whether the blocker is insufficient resources, a placement rule, a missing Fargate profile match, or an unavailable instance shape. Use the [Auto Mode deployment lab](/eks/auto-mode-first-deployment/) for an AWS-provisioned EC2 example and the [requests and limits practice](/practices/eks-requests-limits/) for CPU throttling trade-offs.
