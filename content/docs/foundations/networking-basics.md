---
title: Container networking, and reading connection errors
description: Refused, timed out, or name not resolved. Each connection error points at a different layer. Learn to read them, with evidence from Fargate and EKS.
sidebar:
  order: 7
atlas:
  type: lesson
  services: [Fargate]
  status: aws-verified
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-20
  level: intermediate
  environment: aws
  aws_region: eu-west-2
  tested_with:
    - Amazon ECS on AWS Fargate, platform version 1.4.0, awsvpc network mode
    - Amazon EKS 1.37 with EKS Auto Mode
    - python:3.13-alpine (musl libc resolver)
  competencies:
    - foundations.networking.basics
  references:
    - title: Amazon ECS task networking for Fargate (awsvpc)
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/fargate-task-networking.html
    - title: AWS services for Amazon ECS networking troubleshooting (AWS best practice)
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/networking-troubleshooting.html
    - title: Security group rules (Amazon VPC)
      url: https://docs.aws.amazon.com/vpc/latest/userguide/security-group-rules.html
    - title: Kubernetes, DNS for Services and Pods
      url: https://kubernetes.io/docs/concepts/services-networking/dns-pod-service/
  known_limitations:
    - Error messages are from Python on Alpine (musl). Other languages and C libraries word the same errors differently, but the error class and the timing pattern are the same.
    - Reproduced on Fargate in eu-west-2 on 2026-11-19 and again on 2026-11-21 (evidence/networking in the repository).
---

When a container "can't connect", the error message already tells you which layer to look at. Most engineers skip straight to "it's the network". This lesson shows the three errors you will see most, what each one means, and how long each takes, which is itself a clue.

## How containers get an address

- **ECS with `awsvpc` networking** (the only mode on Fargate): every task gets its **own elastic network interface**, its own private IP address in your subnet, and its **own security groups**. To the VPC, a task looks like a small EC2 instance.
- **EKS with the Amazon VPC CNI** (including Auto Mode): every pod gets a VPC IP address too. Pods usually talk to each other through a **Service**, a stable name and virtual IP that forwards to the pods matching its label selector.

Either way, a container's traffic is subject to **security groups** (and network ACLs), **routes**, and **DNS**.

## Three errors, three layers

We reproduced each case on Fargate: a client task connecting to a small TCP "database" task that only accepts connections from the app's security group.

| What we did | Time | Error | Layer |
|---|---|---|---|
| Correct address and port, from an allowed security group | 179 ms | connected | (works) |
| Correct address, **a port nothing listens on** | 0 ms | `ConnectionRefusedError: [Errno 111] Connection refused` | The host answered: nothing is listening there |
| **A hostname that doesn't exist** | 1 ms | `gaierror: [Errno -2] Name does not resolve` | DNS: there is no such name |
| Correct address and port, **from a security group the database doesn't allow** | 10.1 s | `TimeoutError: timed out` | Something dropped the packets silently: usually a security group, network ACL or route |

Learn the pattern:

- **Refused is fast.** Something received the connection and said no. The network path works; the problem is the port, or the process isn't listening.
- **A DNS error is fast and happens before any connection.** No packet was sent to the database at all. Check the name, and which DNS server the container uses.
- **A timeout is slow, and its length is your client's timeout.** Security groups don't reject, they **drop**, so the client waits until it gives up. A 10-second hang that ends in a timeout almost always means a security group, network ACL or route problem.
- **Check *which* step timed out.** Our first test also "timed out" connecting to `api.ecr.eu-west-2.amazonaws.com:443`, from a task that could clearly reach the internet. The connection itself took 2 ms. What timed out was the client then waiting to *read*: the fake database speaks first, but an HTTPS server sends nothing until the client starts TLS. A timeout after a successful connection is an application or protocol problem, not a network one. Time the connect and the first read separately, as `curl -v` and most client libraries can.

The fake database's own log confirms it: it recorded the allowed connection and **nothing at all** from the blocked one.

## The same errors in Kubernetes

From a client pod on EKS, using HTTP this time:

| Target | Time | Result | Why |
|---|---|---|---|
| `orders-api-ok` (correct Service) | 25 ms | `HTTP 200` | Works |
| `orders-api`, whose selector says `app: probe-contro1` (a typo) | 1 ms | `Connection refused` | The Service exists but has **no endpoints**: no pod matches the selector |
| `orders-api.evidence2.svc.cluster.local` (same Service, full name) | 2 ms | `Connection refused` | Same Service, same problem |
| `orders-api-v2` (a Service that doesn't exist) | 5.0 s | `[Errno -3] Try again` | DNS lookup failed after retries |
| `orders-api-ok.default` (right name, wrong namespace) | 3 ms | `[Errno -2] Name does not resolve` | No such Service in the `default` namespace |

The selector typo is a classic. The Service exists and its name resolves, so DNS looks fine, but with no pods behind it the connection is refused straight away:

```console
$ kubectl get endpointslices -n evidence2
NAME                  ADDRESSTYPE   PORTS     ENDPOINTS    AGE
orders-api-ok-bt66b   IPv4          8080      10.96.2.18   2m12s
orders-api-wgmf9      IPv4          <unset>   <unset>      2m12s
```

An EndpointSlice with no endpoints, next to a Service that "works", means the selector doesn't match any ready pod. That can be a typo, a label change, or pods that are failing their readiness probe (see [health checks](/foundations/health-checks/)).

The two DNS failures behaved differently: a name that doesn't exist anywhere took 5 seconds and returned `Try again`, while a name in a namespace that doesn't have that Service failed in 3 ms. We didn't dig into why. Either way, the error class says "DNS", and the fix is the name.

## A debugging order that works

1. **Read the error class**: DNS, refused or timeout. It tells you the layer.
2. **DNS:** check the exact name. In Kubernetes, remember namespaces (`service.namespace`).
3. **Refused:** check the port, that the process is listening on `0.0.0.0` rather than `127.0.0.1`, and in Kubernetes that the Service has endpoints.
4. **Timeout:** check the destination's security group (does it allow the **source's** security group or address on that port?), then network ACLs, then routes. On ECS, both sides have their own security groups, because each task has its own network interface.

The [ECS networking troubleshooting best practices](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/networking-troubleshooting.html) list the AWS tools for the timeout case, such as VPC Flow Logs and VPC Reachability Analyzer.

## Check yourself

<details>
<summary>A new ECS service can't reach an RDS database. The error appears exactly 30 seconds after each request. What do you check first?</summary>

The database's security group. A delay equal to the client's connect timeout means the packets were dropped silently, which is what a security group does when no rule allows the source. Add an inbound rule on the database port from the new service's security group.

</details>

<details>
<summary>A pod gets "connection refused" from <code>http://payments</code>, and <code>nslookup payments</code> works. Is it DNS?</summary>

No. DNS resolved the Service. "Refused" means nothing accepted the connection: check `kubectl get endpointslices -l kubernetes.io/service-name=payments`. If there are no endpoints, the selector doesn't match any ready pod.

</details>
