---
title: 'Lab: a Lambda function from a container image'
description: In the hosted sandbox, build a container image, run it as a Lambda function, and call it directly and through a function URL that requires AWS sign-in.
sidebar:
  order: 2
  label: 'Lab: Lambda container image'
atlas:
  type: lab
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: beginner
  environment: conceptual
  competencies:
    - lambda.images.requirements
    - ecr.basics.push-pull
  references:
    - title: Create a Lambda function using a container image
      url: https://docs.aws.amazon.com/lambda/latest/dg/images-create.html
    - title: Control access to Lambda function URLs
      url: https://docs.aws.amazon.com/lambda/latest/dg/urls-auth.html
    - title: AWS CloudShell compute environment, specifications and software
      url: https://docs.aws.amazon.com/cloudshell/latest/userguide/vm-specs.html
  known_limitations:
    - The commands have not been run end to end in the hosted sandbox. This page is publicly available as beta guidance, but the procedure is not AWS-verified. Follow the credential check and stop if the observed behavior differs from the instructions.
    - AWS CloudShell supports Docker in eu-west-2. If `docker` is unavailable, build and push the image from your own machine with the temporary credentials from your session page.
  lab:
    tier: sandbox
    prerequisites:
      - GitHub account at least 90 days old and an available hosted sandbox session
      - Browser and a terminal; no AWS account is needed
    duration_minutes: 25
    resources:
      - An ECR repository with one image
      - The `atlas-sandbox-lab` Lambda function (256 MB, 10-second timeout) and a function URL that requires AWS sign-in
      - A CloudWatch Logs log group
    cleanup:
      automated: true
---

You'll package a small Python function as a container image, push it to Amazon ECR, run it on Lambda, and call it two ways. Everything happens in a [sandbox session](/sandbox/): start one, then open **CloudShell** from your session page.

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

## 1. Write the function and its Dockerfile

```bash
mkdir hello && cd hello
cat > app.py <<'EOF'
import json

def handler(event, context):
    name = (event.get("queryStringParameters") or {}).get("name") or event.get("name") or "sandbox"
    return {"statusCode": 200, "headers": {"content-type": "application/json"}, "body": json.dumps({"hello": name})}
EOF
cat > Dockerfile <<'EOF'
FROM public.ecr.aws/lambda/python:3.13
COPY app.py ${LAMBDA_TASK_ROOT}
CMD ["app.handler"]
EOF
```

The AWS base image includes the Lambda runtime interface client, which is what lets Lambda call your `handler`.

## 2. Build and push the image

```bash
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
REGISTRY=$ACCOUNT.dkr.ecr.eu-west-2.amazonaws.com
aws ecr create-repository --repository-name hello --query 'repository.repositoryUri' --output text
aws ecr get-login-password | docker login --username AWS --password-stdin $REGISTRY
docker build --platform linux/amd64 --provenance=false -t $REGISTRY/hello:1 .
docker push $REGISTRY/hello:1
```

`--provenance=false` makes Docker push a plain image rather than an image index with an attestation, which Lambda doesn't accept. Lambda images target a single architecture; this one is `x86_64`, to match how it's built.

## 3. Create the function

```bash
VPC=$(aws ec2 describe-vpcs --filters Name=tag:Name,Values=atlas-sandbox --query 'Vpcs[0].VpcId' --output text)
SUBNET=$(aws ec2 describe-subnets --filters Name=vpc-id,Values=$VPC Name=tag:Name,Values=atlas-sandbox-a --query 'Subnets[0].SubnetId' --output text)
TASKS_SG=$(aws ec2 describe-security-groups --filters Name=vpc-id,Values=$VPC Name=group-name,Values=atlas-tasks --query 'SecurityGroups[0].GroupId' --output text)
FUNCTION=atlas-sandbox-lab
aws lambda create-function --function-name $FUNCTION --package-type Image --code ImageUri=$REGISTRY/hello:1 \
  --role arn:aws:iam::$ACCOUNT:role/atlas-lambda-eu-west-2 --architectures x86_64 --memory-size 256 --timeout 10 \
  --vpc-config "SubnetIds=[$SUBNET],SecurityGroupIds=[$TASKS_SG]" \
  --query 'State' --output text
aws lambda wait function-active-v2 --function-name $FUNCTION && echo active
FUNCTION_ARN=$(aws lambda get-function --function-name $FUNCTION --query 'Configuration.FunctionArn' --output text)
until [ "$(aws lambda list-tags --resource $FUNCTION_ARN --query 'Tags.AtlasSandboxApproved' --output text)" = true ]; do sleep 5; done
echo 'The sandbox watchdog approved the VPC-bound function.'
```

The sandbox only permits this fixed function name. Its first invocation becomes available after the watchdog checks its VPC, memory, timeout, and concurrency settings (usually within a minute).

## 4. Way 1: invoke it directly

```bash
aws lambda invoke --function-name $FUNCTION --cli-binary-format raw-in-base64-out --payload '{"name":"Ada"}' out.json
cat out.json
```

You should see a `statusCode` of 200 and `{"hello": "Ada"}` in the body. The first call is slower: Lambda pulls and starts your image (a cold start).

## 5. Way 1, over HTTP: a function URL that requires sign-in

Try to create a public URL first. The sandbox refuses it:

```bash
aws lambda create-function-url-config --function-name $FUNCTION --auth-type NONE
```

The error is `AccessDeniedException`, from a service control policy on the sandbox. Now create one that requires AWS sign-in:

```bash
URL=$(aws lambda create-function-url-config --function-name $FUNCTION --auth-type AWS_IAM --query FunctionUrl --output text)
curl -s "$URL?name=Ada"; echo
```

Without a signature you get `{"Message":"Forbidden"}`. Sign the request with your session's credentials:

```bash
eval "$(aws configure export-credentials --format env)"
curl -s --aws-sigv4 "aws:amz:eu-west-2:lambda" --user "$AWS_ACCESS_KEY_ID:$AWS_SECRET_ACCESS_KEY" \
  -H "x-amz-security-token: $AWS_SESSION_TOKEN" "$URL?name=Ada"; echo
```

Now you get `{"hello": "Ada"}`. Only callers with AWS credentials allowed to invoke the function get through, which is how internal tools and service-to-service calls usually use function URLs.

## 6. Way 2: from your own machine

On your session page, choose **Show temporary credentials** and paste the `export` lines into a terminal on your laptop. The `aws lambda invoke` and signed `curl` commands above work there too (set `FUNCTION=atlas-sandbox-lab` and `URL` to the function URL first; `curl --aws-sigv4` requires curl 7.75 or newer). This is also the way to build the image if CloudShell has no Docker in your session.

## 7. Finish

There's nothing to delete. When the session ends, the sandbox deletes the function, its URL, the repository and the logs.

## What you practised

- Packaging a Lambda function as a container image, and the two build flags that commonly trip people up.
- Invoking a function directly, and through a function URL with `AWS_IAM` auth.

Next, [Lab: your first Lambda function from a container image](/lambda/container-first-function/) does the same in your own AWS account, with image scanning and immutable tags.
