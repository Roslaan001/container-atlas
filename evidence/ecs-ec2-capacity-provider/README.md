# Evidence: ECS EC2 capacity provider scale-out

Run of [`labs/ecs-ec2-capacity-provider/lab-test.sh`](../../labs/ecs-ec2-capacity-provider/lab-test.sh) for
[`content/docs/ecs/ec2-capacity-provider-lab.mdx`](../../content/docs/ecs/ec2-capacity-provider-lab.mdx).

## AWS run — 2026-12-07, `eu-west-2`

- Used an existing public subnet with an active default route to an internet gateway; the lab did not modify the VPC or subnet.
- AWS CLI 2.41.2; one-to-two `t3.medium` ECS-optimized Amazon Linux 2023 instances.
- The initial instance registered with the ECS cluster, and the first BusyBox task reached `RUNNING`.
- Raising desired count to two caused managed capacity scaling to launch a second instance. The service reached `runningCount=2`, and the tasks ran on two distinct ECS container instances.
- Cleanup deleted the service, task definition, capacity provider association, and CloudFormation stack. The cleanup verifier confirmed the stack, cluster, capacity provider, Auto Scaling group, tagged instances, and active task definitions absent.

The first AWS attempt exposed a startup issue: `systemctl enable --now ecs` held the user-data script while the agent was starting, and no container instance registered. Changing it to `systemctl enable --now --no-block ecs.service` let cloud-init finish; the next run registered the host and passed scale-out and cleanup.
