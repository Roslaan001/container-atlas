# Evidence: Fargate Spot Capacity Reclamation, ALB Target Deregistration Delay, and Keep-Alive Socket Lifecycles

This directory contains a local simulation, an AWS controlled in-flight drain check, and explanatory evidence for:
- [`content/docs/incidents/fargate-spot-interruption-drain.mdx`](../../content/docs/incidents/fargate-spot-interruption-drain.mdx)
- [`content/docs/ecs/capacity-providers.md`](../../content/docs/ecs/capacity-providers.md)

---

## 1. Experiment Overview & Artifacts

- `reproduce.js`: Local model of an ALB-like proxy, two targets, persistent HTTP/1.1 connections, and a modeled drain transition. It does not implement the AWS ALB or Fargate lifecycle.
- `reproduce.sh`: Runs the local model, or with `--aws` deploys a temporary AWS stack, verifies the deployed timeouts, and runs a controlled in-flight request drain check. AWS mode does not trigger Spot reclamation.
- `alb-fargate-spot.yaml`: Standalone CloudFormation template provisioning a 2-AZ VPC, Application Load Balancer, Target Group with configurable `deregistration_delay.timeout_seconds`, ECS Cluster with `FARGATE` and `FARGATE_SPOT`, and an ECS Service with `stopTimeout`.
- `run-2026-11-23.log`: Output from the local simulation harness captured on 2026-11-23. Its 50.0% and 0.0% failure rates are modeled results, not AWS measurements.

---

## 2. Testing limitation

### The Cloud Testing Limitation
AWS does not offer a supported API, CLI command, or AWS Fault Injection Simulator (FIS) action to trigger synthetic **2-minute Fargate Spot interruption warnings (`SpotInterruption`)** on demand for specific running Fargate tasks.
- For EC2 Spot, AWS FIS provides Spot interruption actions.
- For AWS Fargate, microVM capacity reclamation is managed exclusively by internal AWS hypervisors when regional Spot capacity fluctuates.

In production environments, waiting for AWS to randomly reclaim a Fargate Spot task can take hours or days, making automated CI/CD validation unpredictable and costly.

### The local simulation harness
The `reproduce.js` script models an ALB-like proxy and task lifecycle locally. It does not reproduce the exact AWS network or lifecycle mechanics, and its counts are illustrative simulation output:

1. **Persistent Keep-Alive Sockets**: The local client reuses persistent TCP connections with a local proxy.
2. **Modeled state transition `HEALTHY` $\rightarrow$ `DRAINING`**: The harness changes a local state variable and routes requests according to its implementation. This is illustrative and does not establish exact ALB behavior.
3. **Premature Socket Termination**: If the container process shuts down or is killed before the deregistration delay concludes, the open TCP socket is abruptly closed (`ECONNRESET` / `ECONNREFUSED`).
4. **Modeled 502 response**: The local proxy emits a 502 for a modeled backend socket error. Confirm real AWS responses with ALB access logs and target health evidence.

---

## 3. Local simulation output: mismatched vs. synchronized timers

The local simulation was executed on 2026-11-23. Results from `run-2026-11-23.log`:

| Modeled metric | Experiment 1: Mismatched timers | Experiment 2: Synchronized timers | Model output |
| :--- | :---: | :---: | :--- |
| **Modeled target deregistration delay** | **5.0 seconds** (scaled from 300s) | **3.0 seconds** (scaled from 20s) | Input to the simulation only |
| **Modeled process shutdown** | **1.5 seconds** (before modeled drain ends) | **15.0 seconds** (after modeled drain) | Input to the simulation only |
| **Application SIGTERM Action** | Process exits abruptly | Sets `Connection: close` on responses; drains requests | Forces client sockets to disconnect gracefully |
| **Total Client Requests Sent** | 70 requests | 60 requests | Continuous 10 req/sec background traffic |
| **HTTP 200 OK Responses** | 35 requests | **60 requests** | Successful application responses |
| **Modeled HTTP 502 responses** | **35 errors** | **0 errors** | Proxy output, not ALB telemetry |
| **Modeled target socket errors** | 35 x `ECONNREFUSED` | 0 socket errors | Proxy output, not target telemetry |
| **Modeled failure rate** | **50.0%** | **0.0%** | No modeled failures in experiment 2 |

These counts do not verify zero-downtime behavior on AWS. They only show the result produced by the local model under its coded assumptions.

### A timing budget to evaluate

$$\text{ALB Deregistration Delay} + \text{Drain Safety Buffer} \le \text{Container stopTimeout} \le 120\text{ seconds}$$

- **120 seconds**: The documented interruption notice window. Do not treat it as guaranteed application execution time or a universal hard ceiling for every teardown step.
- **Container `stopTimeout`**: Configure it for the measured graceful shutdown, within the platform's supported maximum. This value alone does not extend an interruption notice.
- **ALB deregistration delay**: The default is 300 seconds. Choose a value based on measured in-flight request durations and the application's shutdown behavior; there is no universal 15–20 second setting.

---

## 4. Deployment & Reproduction Instructions

### Local Deterministic Harness (Zero AWS Charges)
```bash
chmod +x reproduce.sh
./reproduce.sh
```

### AWS controlled in-flight drain check (not an interruption test)
```bash
# Deploys the stack, pins a slow request to a Spot task, stops that task through ECS,
# observes target draining and request completion, then cleans up.
# It does not trigger Spot reclamation.
./reproduce.sh --aws
```

The AWS run completed in eu-west-2 on 2026-12-22. It read back `stopTimeout=60` and a 40-second target deregistration delay. The harness pinned a 25-second request to a `FARGATE_SPOT` task, confirmed the request had started in CloudWatch, and then stopped that task through ECS. The ALB target entered `draining`; the in-flight request returned HTTP 200; and the task reached `STOPPED` with `stopCode=UserInitiated`. Application logs recorded `slow-finished`, `sigterm`, and `shutdown-complete`. CloudFormation cleanup was initiated automatically after the check.

This validates the configured ALB and container behavior for a controlled ECS stop with an in-flight request. It does not produce or validate a real `SpotInterruption` event, and it does not establish how every Fargate Spot interruption will behave.

---

## 5. Teardown

When executing the AWS deployment mode (`./reproduce.sh --aws`), the bash script enforces an automatic `trap cleanup EXIT` handler:
1. Initiates `aws cloudformation delete-stack --stack-name atlas-fargate-spot-drain`.
2. Blocks on `aws cloudformation wait stack-delete-complete`.
3. Waits for stack deletion. If deletion fails, inspect CloudFormation events and confirm service-managed resources are gone before rerunning.
