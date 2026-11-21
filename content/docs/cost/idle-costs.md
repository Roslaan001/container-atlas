---
title: Costs that keep running
description: What keeps charging for container workloads when nothing is running, measured and priced in eu-west-2, and how to find each one in your account.
sidebar:
  order: 1
  label: Costs that keep running
atlas:
  type: lesson
  status: aws-verified
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-20
  level: beginner
  environment: aws
  aws_region: eu-west-2
  tested_with:
    - Prices from the AWS Price List API for eu-west-2 on 2026-11-19 and 2026-11-20
    - Measurements from the EKS Auto Mode, ECS Express Mode and Elastic Beanstalk labs on this site
    - AWS CLI 2.41.2
  competencies:
    - finops.costs.idle
  references:
    - title: Amazon EKS pricing
      url: https://aws.amazon.com/eks/pricing/
    - title: Elastic Load Balancing pricing
      url: https://aws.amazon.com/elasticloadbalancing/pricing/
    - title: Amazon VPC pricing (NAT gateways and public IPv4 addresses)
      url: https://aws.amazon.com/vpc/pricing/
    - title: Amazon CloudWatch pricing (log storage)
      url: https://aws.amazon.com/cloudwatch/pricing/
    - title: Beanstalk Cluster architecture (cluster deletion)
      url: https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/beanstalk-cluster-concepts.html
  known_limitations:
    - Prices are for eu-west-2 on the dates shown, from the AWS Price List API. Other Regions differ.
    - The commands find the usual suspects. They don't replace your bill or Cost Explorer, which show every charge.
---

A container that isn't running costs nothing on Fargate or Lambda. **The things around it often don't stop charging.** Every lab on this site has a "cost if you forget to clean up" figure, and almost all of it comes from the items on this page, not from containers.

## What keeps charging

| Item | Price in eu-west-2 | Charges while… | Where we saw it |
|---|---|---|---|
| **EKS control plane** | US$0.10 per hour per cluster (standard support) | the cluster exists, even with no nodes or pods | [EKS Auto Mode lab](/eks/auto-mode-first-deployment/) |
| **Application Load Balancer** | US$0.02646 per hour, plus capacity units | it exists, even with no targets | Every lab with a load balancer |
| **Public IPv4 address** | US$0.005 per hour each, in use or idle | it's allocated | Three per ECS Express Mode service, about four per Beanstalk environment |
| **NAT gateway** | US$0.05 per hour, plus US$0.05 per GB processed | it exists | Not used in our labs, on purpose |
| **Log storage** | US$0.0315 per GB-month | the log group holds data; the default is to keep it **forever** | Beanstalk's shared log groups, which have no retention unless you set one |
| **Things a service deletes later** | whatever they are | the service gets round to it | A Beanstalk Cluster environment's EKS cluster **and its nodes** |

## The one that surprises people: deletion that isn't immediate

When you terminate the last Elastic Beanstalk **Cluster** environment on a set of subnets, Beanstalk deletes its EKS cluster **about three hours later** ([architecture](https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/beanstalk-cluster-concepts.html)). In [our lab](/elastic-beanstalk/cluster-first-environment/) it took 3 hours 0 minutes 50 seconds, and **two nodes kept running the whole time**:

```text title="Sampled after the environment was terminated at 09:03:03 UTC"
09:07  cluster=ACTIVE  c6g.large, c6a.large   public IPv4: 2
11:59  cluster=ACTIVE  c6g.large, c6a.large   public IPv4: 2
12:09  cluster=GONE    no instances           public IPv4: 0
```

That tail cost about **US$1.00**, twice the lab itself: the control plane, both nodes with their Auto Mode fees and storage, and two addresses, at about US$0.32 per hour. The same thing happened for two earlier clusters in the same account (3 h 0 m 26 s and 3 h 0 m 33 s).

## What an idle environment costs per hour

From our labs, with nothing doing any work:

| What's left running | About |
|---|---|
| ECS Express Mode service, one 0.25 vCPU task | US$0.07 per hour |
| Elastic Beanstalk Standard environment, two t3.micro | US$0.07 per hour |
| EKS Auto Mode cluster, one small node and a load balancer | US$0.27 per hour |
| Elastic Beanstalk Cluster environment, two small replicas | US$0.36 per hour |

Over a month (730 hours), that's between about US$50 and US$260 for environments nobody is using.

## Find them in your account

Run these in each Region you use. They only read.

```bash
# EKS clusters (each one charges for its control plane)
aws eks list-clusters

# Load balancers, with the VPC they're in
aws elbv2 describe-load-balancers --query 'LoadBalancers[].[LoadBalancerName,VpcId,CreatedTime]' --output table

# NAT gateways that exist
aws ec2 describe-nat-gateways --filter Name=state,Values=available \
  --query 'NatGateways[].[NatGatewayId,VpcId,CreateTime]' --output table

# Public IPv4 addresses: Elastic IPs, then every public address on a network interface
aws ec2 describe-addresses --query 'Addresses[].[PublicIp,AssociationId]' --output table
aws ec2 describe-network-interfaces --include-managed-resources \
  --query 'NetworkInterfaces[?Association.PublicIp].[Association.PublicIp,Description]' --output table

# Log groups that keep data forever, biggest first
aws logs describe-log-groups --query 'reverse(sort_by(logGroups[?!retentionInDays], &storedBytes))[].[logGroupName,storedBytes]' --output table

# Instances that EKS Auto Mode manages are hidden unless you ask for them
aws ec2 describe-instances --include-managed-resources --filters Name=instance-state-name,Values=running \
  --query 'Reservations[].Instances[].[InstanceId,InstanceType,LaunchTime]' --output table
```

:::caution[`--include-managed-resources` matters]
Instances, volumes and network interfaces that EKS Auto Mode manages don't appear in EC2 describe calls without it, so a check without it can say "nothing running" while nodes are still billing.
:::

## Habits that prevent it

- **Delete in the right order, and verify.** Every lab on this site ends with a read-only `verify-cleanup.sh` for this reason. For resources a service deletes later, check again after the delay.
- **Set log retention** on every log group you create, and on shared ones such as `/aws/elasticbeanstalk/*`.
- **Avoid NAT gateways in experiments.** Public subnets, or VPC endpoints for the few services you need, are usually cheaper for short-lived work. Price both for production.
- **Tag everything** with a project or owner tag, so a forgotten resource can be traced to someone.
- **Set a budget alert.** It doesn't stop spending, but it tells you something is still running. See the [lab safety standard](/about/lab-safety/).
