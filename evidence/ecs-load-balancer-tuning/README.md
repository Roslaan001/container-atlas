# Evidence: ECS load balancer tuning

## AWS run (2026-12-26)

Region: `eu-west-2`. The run used the existing `atlas-lab-ecs-tuning-20261226` cluster and Fargate platform version `1.4.0`. The CloudFormation stack in this directory created a separate two-AZ public VPC, internet gateway, security groups, task and execution roles, CloudWatch log group, ALB, target group, listener, and a one-task ECS service. It did not create or delete the cluster.

The ALB accepted HTTP on port 80. The task security group accepted port 80 only from the ALB security group. Fargate tasks had public IPs to pull the public image and publish logs; the VPC had no NAT gateway.

| Check | Observed result |
|---|---|
| Stack deployment | `CREATE_COMPLETE` |
| Initial release | Revision 1 returned `Container Atlas ECS tuning release 1` through the ALB |
| Rolling update | Updated the service to revision 2; ECS reached steady state with one running task |
| Updated release | The ALB returned `Container Atlas ECS tuning release 2` |
| ALB target health | One healthy target after deployment; the replaced target entered deregistration |
| Target group | `/health`, 15-second interval, 5-second timeout, healthy/unhealthy thresholds 2/2 |
| Deregistration delay | The default 300 seconds; no custom value was set |
| Logs | CloudWatch showed successful `/health` responses and a graceful stop of the previous task |

The task's ECS container health status was `UNKNOWN` because this task definition did not configure a container health check. The healthy result above is the ALB target health result.

This run verifies basic routing and a successful rolling task-definition update. It did not inject a bad health endpoint, block the ALB security-group path, measure failure recovery, or exercise long-running requests during deregistration. It therefore does not measure the benefits of shorter intervals or a shorter deregistration delay.

## Reproduce

The cluster must already exist. From this directory, deploy the stack:

```bash
export AWS_REGION=eu-west-2
STACK_NAME=atlas-lab-ecs-tuning-20261226
CLUSTER_NAME=atlas-lab-ecs-tuning-20261226
aws cloudformation deploy --stack-name "$STACK_NAME" --template-file stack.yaml \
  --capabilities CAPABILITY_IAM \
  --parameter-overrides ClusterName="$CLUSTER_NAME" \
  --tags project=container-atlas lab=ecs-load-balancer-tuning
```

Wait for the service to stabilize, read the stack's `LoadBalancerDnsName` output, and request `/`. The stack starts revision 1. Update the service to the `TaskDefinitionV2Arn` output and wait for it to stabilize to observe revision 2. Check target health with `aws elbv2 describe-target-health` using the target group attached to the ECS service.

The ALB is public HTTP and incurs hourly charges while it exists. The Fargate task also incurs usage charges. Remove the service and network resources after use with:

```bash
AWS_REGION=eu-west-2 STACK_NAME=atlas-lab-ecs-tuning-20261226 ./cleanup.sh
```

Cleanup deletes the CloudFormation stack and leaves the separately created ECS cluster intact.
