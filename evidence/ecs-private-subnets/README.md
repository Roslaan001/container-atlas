# Evidence: Fargate tasks in private subnets

Measurements for [`content/docs/networking/private-subnets.md`](../../content/docs/networking/private-subnets.md).

`reproduce-ecs.sh` deploys `stack.yaml` (a VPC with a public and a private subnet in one Availability Zone, a
private ECR repository, an ECS cluster, a log group with 1-day retention and an execution role), copies the
`python:3.13-alpine` image into the private repository, then runs the same task in the private subnet three times:
with no outbound path, with interface endpoints for ecr.api, ecr.dkr and logs plus an S3 gateway endpoint, and with a
NAT gateway. It deletes the endpoints, the NAT gateway, its Elastic IP and the stack on exit. Cost: about US$0.02.
If it's interrupted hard, delete the NAT gateway and Elastic IP tagged project=container-atlas, any VPC endpoints in
the stack's VPC, and then the stack `atlas-ecs-private`.

`run-2026-11-20.log` is the output of the run in eu-west-2 on 2026-11-20 (AWS CLI 2.41.2, Podman 6.1.3). `run-2026-11-21.log` is a second run on 2026-11-21 with the same results; only IDs, timings and the random test secret differ.
