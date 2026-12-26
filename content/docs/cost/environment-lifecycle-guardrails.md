---
title: Check quotas before deployment and prove cleanup afterward
description: Use a preflight quota review and a post-deployment inventory to avoid blocked rollouts and lingering AWS charges.
sidebar:
  order: 3
  label: Quotas and cleanup
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: intermediate
  environment: conceptual
  services: [AWS]
  competencies:
    - finops.quotas.plan
    - finops.costs.cleanup
  references:
    - title: AWS Service Quotas user guide
      url: https://docs.aws.amazon.com/servicequotas/latest/userguide/intro.html
    - title: Amazon EC2 service quotas
      url: https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-resource-limits.html
    - title: AWS Budgets
      url: https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-managing-costs.html
    - title: AWS Batch troubleshooting
      url: https://docs.aws.amazon.com/batch/latest/userguide/troubleshooting.html
---

Treat a deployment as a resource lifecycle: check whether the account can create it, understand temporary peak capacity during rollout, then remove and verify every resource it created. A quota failure can look like a stuck deployment; incomplete cleanup can keep charging after the application is gone.

## Preflight the quota, not just the steady state

List the resources the deployment can create at its peak: instances or vCPUs, load balancers, public IPv4 addresses, ENIs, and service-specific resources. Then compare that peak with the applicable quota in the target account and Region.

Deployment strategies can temporarily need more resources than the final desired count. An immutable or rolling replacement may create new capacity before old capacity is removed. Include that overlap, other workloads in the account, and any maximum-size settings in the estimate. If the quota is insufficient, request an increase before the maintenance window and verify the approved quota has propagated.

Service Quotas and the service's own status or event messages are the source of truth. A quota increase does not make an invalid configuration valid, and a deployment blocked by subnet IPs or IAM policy needs a different fix.

## Build a resource inventory before you start

Record the account, Region, stack or environment name, and expected resources. Include resources created indirectly by managed services, such as load balancers, target groups, log groups, security groups, network interfaces, and managed compute. Record which are owned by the service and which the operator must delete separately.

## Delete, then prove

After the workload is removed:

1. Confirm the service or stack reports deletion complete.
2. Re-run read-only inventory queries for each resource family in the same account and Region.
3. Check service-managed resources that delete asynchronously again after the documented delay.
4. Inspect Cost Explorer or billing data later for charges that outlive the resource itself.
5. Keep the cleanup evidence with the exercise record, including any resource that intentionally remains.

An empty list is useful only if the query covered the right Region, account, resource type, and service-managed resources. The [cost guide](/cost/idle-costs/) describes common lingering charges; the [lab safety standard](/about/lab-safety/) requires a read-only cleanup check for AWS labs.
