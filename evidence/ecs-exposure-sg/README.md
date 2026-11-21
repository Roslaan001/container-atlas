# Evidence: load balancer-only exposure and security groups between services

Measurements for [`content/docs/networking/exposure-and-security-groups.md`](../../content/docs/networking/exposure-and-security-groups.md).

`reproduce-ecs.sh` deploys `stack.yaml` (a VPC with two public and two private subnets, a NAT gateway, an
internet-facing Application Load Balancer, a one-task ECS service in the private subnets with no public IP, and
security groups for the load balancer, the api, a client and another service), calls the load balancer from the
internet, inspects the api task's network interface, runs short client tasks in the private subnets before and
after adding a rule that allows the client's security group, and deletes everything (the added rule first).
Cost: about US$0.03. If it's interrupted hard, remove any inbound rule on the api security group that references
the client group, then delete the stack `atlas-ecs-exposure`.

`run-2026-11-20.log` is the output of the run in eu-west-2 on 2026-11-20 (AWS CLI 2.41.2). `run-2026-11-21.log` is a second run on 2026-11-21 with the same results; only IDs, timings and the random test secret differ.
