---
title: 'Lab: a private web service on ECS, reached three ways'
description: In the hosted sandbox, run a Fargate service behind an internal load balancer, then reach it from CloudShell inside the VPC, through ECS Exec and port forwarding, and through a load balancer only you can reach.
sidebar:
  order: 1
  label: 'Lab: private ECS service'
atlas:
  type: lab
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: beginner
  environment: conceptual
  competencies:
    - ecs.concepts.task-definition
    - networking.exposure.load-balancer-only
  references:
    - title: Monitor Amazon ECS containers with ECS Exec
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/ecs-exec.html
    - title: Using AWS CloudShell in Amazon VPC
      url: https://docs.aws.amazon.com/cloudshell/latest/userguide/using-cshell-in-vpc.html
    - title: Create an Application Load Balancer
      url: https://docs.aws.amazon.com/elasticloadbalancing/latest/application/create-application-load-balancer.html
    - title: Start a session (AWS Systems Manager)
      url: https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-sessions-start.html
  known_limitations:
    - The commands have not been run end to end in the hosted sandbox. This page is publicly available as beta guidance, but the procedure is not AWS-verified. Follow the credential check and stop if the observed behavior differs from the instructions.
  lab:
    tier: sandbox
    prerequisites:
      - GitHub account at least 90 days old and an available hosted sandbox session
      - Browser and a terminal; no AWS account is needed
    duration_minutes: 40
    resources:
      - An Amazon ECR repository (`lab/web`) with one image
      - An ECS cluster, task definition and service (two Fargate tasks, 0.25 vCPU and 512 MiB each)
      - An internal Application Load Balancer and target group
      - Optional, step 7, a public Application Load Balancer and target group, reachable only from your IP address
      - A CloudWatch Logs log group
    cleanup:
      automated: true
---

You'll run a small web server on Fargate that nothing on the internet can reach, then reach it yourself in three different ways. This is the shape of most production services: private tasks behind a load balancer, with operators reaching them through controlled paths.

Everything happens in a [sandbox session](/sandbox/). Start one, then open **CloudShell** from your session page.

## Before you create resources: check the session

Run this in each terminal you'll use for AWS CLI commands: CloudShell, or your own machine after exporting the session's temporary credentials. It only asks AWS who the current credentials belong to. Continue only when the ARN is the sandbox learner role; if it isn't, stop and reopen the terminal from your active sandbox session.

```bash
export AWS_REGION=eu-west-2 AWS_DEFAULT_REGION=eu-west-2
ARN=$(aws sts get-caller-identity --query Arn --output text) || exit 1
case "$ARN" in
  arn:aws:sts::*:assumed-role/AtlasLearner-eu-west-2/gh-*) printf 'Sandbox role confirmed: %s\n' "$ARN" ;;
  *) printf 'STOP: these are not Container Atlas sandbox credentials: %s\n' "$ARN" >&2; exit 1 ;;
esac
```

This check helps catch a personal AWS profile or a different account before the lab creates anything. It does not replace the sandbox's service limits or cost controls.

## 1. Look up what's already in the account

The sandbox account comes with a VPC, security groups and roles. Save their IDs in variables:

```bash
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
VPC=$(aws ec2 describe-vpcs --filters Name=tag:Name,Values=atlas-sandbox --query 'Vpcs[0].VpcId' --output text)
SUBNETS=$(aws ec2 describe-subnets --filters Name=vpc-id,Values=$VPC --query 'Subnets[].SubnetId' --output text)
sg() { aws ec2 describe-security-groups --filters Name=vpc-id,Values=$VPC Name=group-name,Values=$1 --query 'SecurityGroups[0].GroupId' --output text; }
TASKS_SG=$(sg atlas-tasks); INTERNAL_SG=$(sg atlas-alb-internal); PUBLIC_SG=$(sg atlas-alb-public)
echo "$VPC | $SUBNETS | tasks $TASKS_SG | internal $INTERNAL_SG | public $PUBLIC_SG"
```

`atlas-tasks` accepts traffic only from inside the VPC and from the public load balancer's group. You can't add rules to it: the sandbox denies security group changes.

## 2. Register a task definition

The task security group allows traffic only to private AWS endpoints and S3. Build in the regular CloudShell tab, then push to the learner account's private ECR repository so Fargate can pull it through those endpoints:

```bash
REGISTRY="$ACCOUNT.dkr.ecr.eu-west-2.amazonaws.com"
aws ecr create-repository --repository-name lab/web >/dev/null
aws ecr get-login-password | docker login --username AWS --password-stdin "$REGISTRY"
docker pull public.ecr.aws/nginx/nginx:stable
docker tag public.ecr.aws/nginx/nginx:stable "$REGISTRY/lab/web:stable"
docker push "$REGISTRY/lab/web:stable"
```

```bash
aws logs create-log-group --log-group-name /ecs/web
cat > web.json <<EOF
{
  "family": "web",
  "networkMode": "awsvpc",
  "requiresCompatibilities": ["FARGATE"],
  "cpu": "256",
  "memory": "512",
  "executionRoleArn": "arn:aws:iam::$ACCOUNT:role/atlas-ecs-task-execution-eu-west-2",
  "taskRoleArn": "arn:aws:iam::$ACCOUNT:role/atlas-ecs-task-eu-west-2",
  "containerDefinitions": [{
    "name": "web",
    "image": "$REGISTRY/lab/web:stable",
    "essential": true,
    "portMappings": [{ "containerPort": 80 }],
    "logConfiguration": { "logDriver": "awslogs", "options": {
      "awslogs-group": "/ecs/web", "awslogs-region": "eu-west-2", "awslogs-stream-prefix": "web" } }
  }]
}
EOF
aws ecs register-task-definition --cli-input-json file://web.json --query 'taskDefinition.taskDefinitionArn'
```

The **execution role** lets ECS pull the image and write logs. The **task role** is what your container runs as; `atlas-ecs-task-eu-west-2` allows ECS Exec, which you'll use in step 5.

## 3. Create an internal load balancer

```bash
TG=$(aws elbv2 create-target-group --name web-internal --protocol HTTP --port 80 --vpc-id $VPC --target-type ip \
  --query 'TargetGroups[0].TargetGroupArn' --output text)
ALB=$(aws elbv2 create-load-balancer --name web-internal --scheme internal --subnets $SUBNETS --security-groups $INTERNAL_SG \
  --query 'LoadBalancers[0].LoadBalancerArn' --output text)
aws elbv2 create-listener --load-balancer-arn $ALB --protocol HTTP --port 80 \
  --default-actions Type=forward,TargetGroupArn=$TG --query 'Listeners[0].ListenerArn'
```

`--scheme internal` gives the load balancer only private addresses, so it can't be reached from outside the VPC whatever its security group says.

## 4. Run the service

```bash
aws ecs create-cluster --cluster-name lab --query 'cluster.status'
aws ecs create-service --cluster lab --service-name web --task-definition web --desired-count 2 \
  --launch-type FARGATE --enable-execute-command \
  --network-configuration "awsvpcConfiguration={subnets=[${SUBNETS//[[:space:]]/,}],securityGroups=[$TASKS_SG],assignPublicIp=ENABLED}" \
  --load-balancers targetGroupArn=$TG,containerName=web,containerPort=80 --query 'service.status'
aws ecs wait services-stable --cluster lab --services web && echo stable
```

The tasks get public addresses, but the task security group blocks arbitrary outbound connections. Image pulls, logs, and ECS Exec use private AWS endpoints; the S3 gateway endpoint serves ECR image layers. The tasks still can't be reached from the internet, because `atlas-tasks` doesn't allow it.

## 5. Way 1: from inside the account

**Prove it's private.** CloudShell normally runs outside your VPC, so this times out:

```bash
DNS=$(aws elbv2 describe-load-balancers --load-balancer-arns $ALB --query 'LoadBalancers[0].DNSName' --output text)
echo $DNS
curl -s -m 5 http://$DNS || echo "timed out: the load balancer is internal"
```

**Reach it from inside the VPC.** In CloudShell, choose **Actions → Create VPC environment**, and pick VPC `atlas-sandbox`, subnet `atlas-sandbox-a` and security group `atlas-cloudshell`. In the new tab, paste the DNS name you echoed:

```bash
curl -s http://<the DNS name> | grep -i '<title>'
```

You should see `<title>Welcome to nginx!</title>`. The VPC environment has no internet access in these subnets, so run AWS CLI commands in your first CloudShell tab, not this one.

**Get a shell inside a task with ECS Exec.** Back in the first tab:

```bash
command -v session-manager-plugin || sudo dnf install -y https://s3.amazonaws.com/session-manager-downloads/plugin/latest/linux_64bit/session-manager-plugin.rpm
TASK=$(aws ecs list-tasks --cluster lab --service-name web --query 'taskArns[0]' --output text)
aws ecs execute-command --cluster lab --task $TASK --container web --interactive --command "curl -s localhost"
```

## 6. Way 2: from your own machine

On your session page, choose **Show temporary credentials** and paste the `export` lines into a terminal on your laptop. You need the [AWS CLI](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html) and the [Session Manager plugin](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-install-plugin.html). Then:

```bash
TASK=$(aws ecs list-tasks --cluster lab --service-name web --query 'taskArns[0]' --output text)
RUNTIME=$(aws ecs describe-tasks --cluster lab --tasks $TASK --query 'tasks[0].containers[0].runtimeId' --output text)
aws ssm start-session --target "ecs:lab_${TASK##*/}_${RUNTIME}" \
  --document-name AWS-StartPortForwardingSession --parameters '{"portNumber":["80"],"localPortNumber":["8080"]}'
```

Open `http://localhost:8080` in your browser. The connection goes through Session Manager, so nothing about the task changed: it's still private.

## 7. Optional, way 3: a public load balancer only you can reach

This step adds a second load balancer, which is most of what a session costs the project. If you've seen the nginx page through ways 1 or 2, you can skip it and go to step 8.

Back in CloudShell:

```bash
TG2=$(aws elbv2 create-target-group --name web-public --protocol HTTP --port 80 --vpc-id $VPC --target-type ip \
  --query 'TargetGroups[0].TargetGroupArn' --output text)
PUB=$(aws elbv2 create-load-balancer --name web-public --scheme internet-facing --subnets $SUBNETS --security-groups $PUBLIC_SG \
  --query 'LoadBalancers[0].LoadBalancerArn' --output text)
aws elbv2 create-listener --load-balancer-arn $PUB --protocol HTTP --port 80 \
  --default-actions Type=forward,TargetGroupArn=$TG2 --query 'Listeners[0].ListenerArn'
aws ecs update-service --cluster lab --service web --query 'service.status' --load-balancers \
  targetGroupArn=$TG,containerName=web,containerPort=80 targetGroupArn=$TG2,containerName=web,containerPort=80
aws ecs wait services-stable --cluster lab --services web
aws elbv2 describe-load-balancers --load-balancer-arns $PUB --query 'LoadBalancers[0].DNSName' --output text
```

Open `http://<that DNS name>` on the device you started the session from: you'll see the nginx page. From any other network, for example a phone on mobile data, it times out. `atlas-alb-public` allows only the address on your session page. If your address changed, choose **Use my current address** there.

A target group can belong to only one load balancer, which is why the service now has two.

## 8. Finish

You don't need to delete anything. When you choose **End the session** on your session page, or when the hour is up, the sandbox deletes the service, cluster, ECR repository, load balancers, target groups, task definition and logs, and checks that the account is empty before the next learner gets it.

## What you practised

- A task definition's execution role versus its task role.
- An internal load balancer, and why `--scheme internal` keeps a service private regardless of security groups.
- Three ways operators reach private services: from inside the network, through Session Manager, and through an IP-restricted entry point.

Next, [Expose only the load balancer, and connect services by security group](/networking/exposure-and-security-groups/) measures the same pattern in more detail.
