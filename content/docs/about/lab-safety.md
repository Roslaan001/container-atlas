---
title: Lab safety standard
description: The cost, permissions, resource inventory, and cleanup checks provided for Container Atlas AWS labs.
atlas:
  type: meta
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  references:
    - title: AWS Budgets best practices
      url: https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-best-practices.html
    - title: Amazon VPC quotas
      url: https://docs.aws.amazon.com/vpc/latest/userguide/amazon-vpc-limits.html
    - title: Understanding your AWS bill
      url: https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/getting-viewing-bill.html
---

AWS labs may create billable resources in an account you control. Each lab lists its expected resources, cost estimate, permissions, and cleanup checks to help you plan and confirm cleanup. These controls reduce the chance of unexpected costs; they cannot guarantee that AWS charges will match an estimate or that cleanup will succeed on the first attempt. The site build rejects AWS labs that omit required safety metadata.

## Before you start any AWS lab

1. **Use a sandbox account, not production.** A dedicated account (for example, a member account in AWS Organizations) keeps lab resources and their permissions away from anything that matters.
2. **Set up a budget alert.** In AWS Budgets, create a monthly cost budget with an email alert at a low threshold, such as US$5. A budget alert does **not** stop spending; it warns when actual or forecast spend crosses a threshold. Alerts can be delayed, so use the lab's resource checks to confirm cleanup.
3. **Use credentials with only the permissions the lab lists,** and don't use the account's root user.
4. **Check the Region.** Check the Region used for the price estimate and any recorded AWS run. Prices can differ between Regions.

## What every AWS lab tells you up front

| Item | Why |
|---|---|
| **Cost estimate** for finishing in the stated time | So you can decide before you start. |
| **Hourly cost if you forget to clean up**, with the date prices were checked | The real risk is not the lab, it's the resources left running afterwards. |
| **Main cost drivers** | So you understand *why* it costs money, which is part of the lesson. |
| **Resource inventory** | Every resource the lab creates, so you can find anything left behind. |
| **Permissions** | What your credentials need. |
| **Cleanup command and a verification command** | Cleanup is only finished when a command confirms nothing is left. |

## Rules for lab authors

- **Provision with CloudFormation** (or a script that only uses read and create calls you can review). One stack per lab means one place to delete.
- **Tag everything** with `project=container-atlas` and the lab name.
- **Mind account quotas.** The default quota is five VPCs per Region and can be adjusted. For a lab that creates a VPC, compare the account's current quota with its existing VPCs before deployment.
- **Prefer the cheapest shape that still teaches the point:** no NAT gateways unless the lab is about NAT, one Availability Zone unless the service requires two, minimum task sizes, log retention of one day.
- **Never assume automatic cleanup worked.** Some resources are created *by AWS services on your behalf* (load balancers created by ECS Express Mode, log groups created by Lambda) and are not part of your stack. The lab must list them and verify they are gone.
- **Price from the AWS Price List API or the official pricing pages,** on a stated date, for a stated Region. Never from memory.
- **Run the whole lab, including cleanup, in AWS before publishing.** That is what `status: aws-verified` means here.
- **Document failure recovery:** what to do if the deploy fails halfway, and how to clean up manually if the scripted cleanup fails.

## If something is left running

1. Run the lab's verification command to see what remains.
2. Search by tag in the AWS console with **Resource Groups & Tag Editor**: Region set to the lab's Region, tag `project` = `container-atlas`. The tagging API can list resources that were deleted recently, so confirm each one in its own service console.
3. Delete the lab's CloudFormation stack. If deletion fails, open the stack's **Events** tab. The first `DELETE_FAILED` event names the resource that blocked it.
4. Review **Billing → Bills** after usage has been reported. Use the lab's resource checks for immediate verification because the bill can lag behind activity.
