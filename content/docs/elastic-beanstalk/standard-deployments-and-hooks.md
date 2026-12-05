---
title: Beanstalk Standard deployment strategies and platform hooks
description: How Elastic Beanstalk deploys Docker on EC2, comparing All-at-Once, Rolling, Additional Batch, and Immutable rollouts, configuring .platform hooks, and reading eb-engine logs.
sidebar:
  order: 4
  label: Deployment strategies & hooks
atlas:
  type: lesson
  services: [Elastic Beanstalk, EC2]
  status: locally-tested
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-23
  level: intermediate
  environment: local
  tested_with:
    - Amazon Linux 2023 Elastic Beanstalk Docker platform
    - AWS CLI 2.41.2
  competencies:
    - elastic-beanstalk.standard.deployment-policies
    - elastic-beanstalk.deploy.docker
  references:
    - title: Deployment policies and configurations (Elastic Beanstalk)
      url: https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/using-features.rolling-version-deploy.html
    - title: Extending Elastic Beanstalk Linux platforms (.platform hooks)
      url: https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/platforms-linux-extend.html
    - title: Viewing Elastic Beanstalk logs
      url: https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/using-features.logging.html
---

On **Elastic Beanstalk Standard**, container applications run directly on dedicated Amazon EC2 instances managed by an Auto Scaling Group behind an Application Load Balancer.

Unlike modern container orchestrators (such as Amazon ECS or Amazon EKS) where a central control plane coordinates container tasks, Elastic Beanstalk relies on a host-level deployment daemon called **`eb-engine`**. 

Understanding how `eb-engine` executes deployments, how to select an appropriate deployment policy, and how to customize host initialization using `.platform` hooks is essential for running production workloads without downtime.

---

## 1. Comparing the Five Deployment Policies

Elastic Beanstalk provides five distinct deployment policies. Choosing the wrong policy can result in dropped connections, reduced capacity during peak hours, or broken deployments stuck in production.

```text
1. All-at-Once:
   [Batch 1: Instance 1, 2, 3, 4] -> Stop Container -> Deploy New -> Start Container
   * CAPACITY DROPS TO 0% * -> 100% Downtime during container reboot

2. Rolling:
   [Batch 1: Instance 1, 2] -> Take OOS -> Deploy New -> Put In-Service
   [Batch 2: Instance 3, 4] -> Take OOS -> Deploy New -> Put In-Service
   * Capacity reduced to 50% during rollout *

3. Rolling with Additional Batch:
   Spawn Instance 5, 6 -> Deploy New -> Put In-Service
   Instance 1, 2 -> Terminate
   Spawn Instance 7, 8 -> Deploy New -> Put In-Service
   Instance 3, 4 -> Terminate
   * Capacity remains >= 100% throughout deployment *

4. Immutable:
   Spawn Temporary ASG (Instance 5, 6, 7, 8) -> Deploy New -> Validate Health
   If Healthy -> Switch ALB traffic -> Terminate Old ASG
   If Unhealthy -> Terminate Temporary ASG -> Zero production impact

5. Blue/Green (CNAME Swap):
   Deploy Environment B in parallel -> Validate via Test DNS -> Swap CNAME with Environment A
```

### Policy Trade-Off Matrix

| Policy | Capacity During Rollout | Rollout Speed | Rollback Mechanism | Cost Impact | Production Recommendation |
|---|---|---|---|---|---|
| **All-at-Once** | Drops to 0% | Fastest (~2 mins) | Manual redeploy | $0.00 | **Dev/Testing only**. Never in production. |
| **Rolling** | Degraded (e.g., 50–75%) | Moderate (~5–10 mins) | Rollback redeploy | $0.00 | Acceptable if cluster is over-provisioned. |
| **Rolling with Additional Batch** | **Guaranteed $\ge 100\%$** | Moderate (~8–12 mins) | Rollback redeploy | Temporary extra EC2 instances during deployment | **Recommended for standard services**. |
| **Immutable** | Guaranteed 100% | Slow (~15–20 mins) | **Instant automated termination of temp ASG** | Doubles EC2 count during rollout | **Recommended for mission-critical deployments**. |
| **Blue/Green** | Guaranteed 100% | Slowest | Instant DNS swap back | Doubles infrastructure cost indefinitely | Recommended for major database or schema migrations. |

---

## 2. Configuring Deployment Policies via `.ebextensions`

Configure deployment policies programmatically using YAML configuration files in the `.ebextensions/` folder:

```yaml
# .ebextensions/01-deployment-policy.config
option_settings:
  aws:elasticbeanstalk:command:
    DeploymentPolicy: RollingWithAdditionalBatch
    BatchSizeType: Percentage
    BatchSize: 50
  aws:autoscaling:updatepolicy:rollingupdate:
    RollingUpdateEnabled: true
    RollingUpdateType: Health
    MinInstancesInService: 2
```

For **Immutable deployments**, configure:

```yaml
# .ebextensions/01-immutable-deployment.config
option_settings:
  aws:elasticbeanstalk:command:
    DeploymentPolicy: Immutable
```

---

## 3. Extending the Host Runtime with `.platform` Hooks

In Amazon Linux 2023 (AL2023) and AL2 platforms, Elastic Beanstalk executes deployment hooks located inside the `.platform/` directory of your application archive:

```text
my-app/
├── Dockerfile
├── docker-compose.yml
├── .ebextensions/
│   └── 01-options.config
└── .platform/
    ├── hooks/
    │   ├── prebuild/      # Runs before Docker build / container download
    │   │   └── 01-validate-disk.sh
    │   ├── predeploy/     # Runs before container starts, after files extracted
    │   │   └── 01-db-migrate.sh
    │   └── postdeploy/    # Runs after container is healthy and traffic starts
    │       └── 01-warm-cache.sh
    └── nginx/
        └── conf.d/        # Custom Nginx reverse proxy configuration
            └── custom-timeouts.conf
```

### Hook Execution Rules
1. **Executable bit required:** Hook files must have executable permissions in git (`chmod +x .platform/hooks/*/*.sh`). If git commits the file as `100644` instead of `100755`, `eb-engine` skips execution or fails with `Permission denied`.
2. **Sequential execution:** Scripts execute in alphabetical order (`01-...`, `02-...`).
3. **Exit codes matter:** If any hook script exits with a non-zero exit code (`exit 1`), `eb-engine` aborts the deployment immediately and flags the environment state as `Degraded` or `Severe`.
4. **Environment variables:** Hook scripts execute in root shell context without your application's environment variables pre-loaded. Retrieve environment variables using the `get-config` utility:

```bash
#!/usr/bin/env bash
# .platform/hooks/predeploy/01-db-migrate.sh
set -eo pipefail

echo "==> Fetching database URL from Beanstalk configuration..."
DATABASE_URL=$(/opt/elasticbeanstalk/bin/get-config environment -k DATABASE_URL)

echo "==> Running database migrations..."
docker run --rm -e DATABASE_URL="$DATABASE_URL" my-registry.example.com/api:latest npm run migrate
```

---

## 4. Customizing Nginx Reverse Proxy

On AL2023 Docker environments, Elastic Beanstalk runs an **Nginx** reverse proxy on port 80 of the EC2 instance, forwarding requests to the container on port 5000 (or the port defined in `PORT` / `EXPOSE`).

To increase proxy timeouts or payload limits (e.g., file uploads), place configuration files in `.platform/nginx/conf.d/`:

```nginx
# .platform/nginx/conf.d/proxy.conf
client_max_body_size 50M;
proxy_connect_timeout 60s;
proxy_read_timeout 60s;
proxy_send_timeout 60s;
```

`eb-engine` automatically merges files in `conf.d/` into the main Nginx configuration and tests syntax with `nginx -t` before reloading.

---

## 5. Investigating Deployment Failures via Logs

When a Beanstalk deployment fails, the AWS Console often displays generic error messages like:

```text
Configuration update: The configuration update has finished with errors.
Application deployment failed: Hook prebuild failed with error code 1.
```

To pinpoint the root cause, inspect the host log files directly via SSH or `eb logs`:

### Primary Log Hierarchy

| Log File | Location | Purpose |
|---|---|---|
| **`eb-engine.log`** | `/var/log/eb-engine.log` | **Primary deployment log.** Records every step, `.ebextension`, and `.platform/hooks/` execution with stdout/stderr. |
| **`eb-hooks.log`** | `/var/log/eb-hooks.log` | Records hook execution return codes and run times. |
| **`docker.log`** | `/var/log/docker.log` | Docker daemon events, image pull progress, and container startup. |
| **`nginx/error.log`** | `/var/log/nginx/error.log` | Nginx reverse proxy 502 Bad Gateway and connection refused errors. |

### Inspecting `eb-engine.log`
To view the exact failure line from your terminal:

```bash
eb ssh my-env --command "sudo tail -n 100 /var/log/eb-engine.log"
```

Look for the error block:
```text
2026/11/23 10:14:22.128456 [INFO] Running script: .platform/hooks/predeploy/01-db-migrate.sh
2026/11/23 10:14:23.456789 [ERROR] Script .platform/hooks/predeploy/01-db-migrate.sh failed with error: exit status 1
2026/11/23 10:14:23.456801 [ERROR] Output: Error: Connection refused at 10.0.2.14:5432
2026/11/23 10:14:23.456810 [INFO] Step "predeploy" failed. Aborting deployment.
```
