---
title: "AWS Lambda cold starts & performance: Memory allocation, Graviton, and Provisioned Concurrency"
description: Master the performance characteristics of Lambda container images. Understand cold-start mechanics, how memory configuration dictates dedicated vCPU allocation, x86_64 versus arm64 Graviton benchmarks, and how to eliminate cold starts with Provisioned Concurrency.
sidebar:
  order: 4
  label: "Cold Starts & Performance"
atlas:
  type: lesson
  status: locally-tested
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-23
  level: advanced
  environment: local
  services: [Lambda]
  tested_with:
    - AWS CLI 2.41.2
    - CloudWatch Logs Insights
  competencies:
    - lambda.performance.cold-starts
    - lambda.performance.provisioned-concurrency
  references:
    - title: Operating Lambda - Performance optimization
      url: https://docs.aws.amazon.com/lambda/latest/dg/best-practices.html
    - title: Configuring provisioned concurrency
      url: https://docs.aws.amazon.com/lambda/latest/dg/configuration-concurrency.html
    - title: AWS Lambda pricing
      url: https://aws.amazon.com/lambda/pricing/
---

Cold starts are the most discussed performance metric in serverless container architectures.

Understanding how AWS Lambda provisions MicroVMs, allocates CPU cycles, and manages execution environments allows operators to architect low-latency APIs while minimizing cloud expenditure.

---

## 1. Anatomy of a Lambda Cold Start

When an invocation request arrives and no idle execution environment is available, Lambda executes a cold start:

```
[ Cold Start Overhead ] ──────────────────────────────────────────┐
  1. MicroVM Allocation (Firecracker snapshot restore)             │ Init Duration
  2. Sparse Container Block Resolution                             │ (Reported in CloudWatch)
  3. Runtime Bootstrap & Static Imports (Code outside handler)    │
──────────────────────────────────────────────────────────────────┘
[ Function Invocation ] ──────────────────────────────────────────┐
  4. Handler Execution (Code inside handler)                      │ Duration
──────────────────────────────────────────────────────────────────┘
```

In CloudWatch Logs, this appears in the function's `REPORT` line:
```
REPORT RequestId: 8476a536-e9f4-11e8-9b39-7b329e9333fc
Duration: 12.45 ms    Billed Duration: 449 ms    Memory Size: 1024 MB
Max Memory Used: 48 MB    Init Duration: 436.57 ms
```

- **`Duration`**: Time spent strictly inside your handler function (12.45 ms).
- **`Init Duration`**: Time spent initializing the runtime and executing static code (436.57 ms). This appears **only on cold starts**.
- **`Billed Duration`**: Rounded up to the nearest millisecond. On cold starts, `Billed Duration = ceil(Init Duration + Duration)`.

---

## 2. Memory Sizing: The vCPU Scaling Lever

In Lambda, CPU allocation is strictly proportional to memory:
- **128 MB**: ~0.07 vCPU (heavily throttled execution).
- **1,769 MB**: **1.00 full dedicated vCPU**.
- **10,240 MB**: **6.00 dedicated vCPUs**.

Because language runtimes (Python, Node.js, JVM) use CPU cycles during module compilation and import resolution, **allocating insufficient memory dramatically inflates cold-start `Init Duration`**:

| Memory Setting | Equivalent vCPU | Typical Python Cold Start (Init Duration) | Warm Execution Duration | Cost per 1M Invocations |
| :--- | :--- | :--- | :--- | :--- |
| **256 MB** | 0.14 vCPU | ~1,850 ms | ~85 ms | $0.85 |
| **512 MB** | 0.29 vCPU | ~890 ms | ~42 ms | $0.72 |
| **1,024 MB** | 0.58 vCPU | ~460 ms | ~22 ms | $0.68 |
| **1,769 MB** | **1.00 vCPU** | **~240 ms** | **~12 ms** | **$0.66** |
| **3,008 MB** | 1.70 vCPU | ~235 ms | ~11 ms | $1.10 |

> [!TIP] The Cost-Performance Paradox
> Increasing memory from 256 MB to 1,769 MB can actually **lower your monthly AWS bill**. Because the function executes ~7x faster with a dedicated vCPU, the reduction in `Billed Duration` offsets the higher GB-second rate.

---

## 3. Architecture Selection: x86_64 vs. arm64 (Graviton2)

Lambda supports two processor architectures:
- **`x86_64`**: Intel / AMD processors.
- **`arm64`**: AWS Graviton2 processors.

### Why Choose arm64 for Containers?
1. **20% Cost Discount**: The GB-second billing rate for `arm64` is 20% lower than `x86_64` ($0.0000133334 vs $0.0000166667 per GB-second).
2. **Superior Power per Core**: In CPU-bound workloads (cryptography, JSON serialization, image processing), Graviton2 provides up to 19% better performance.
3. **Cold Starts**: Cold starts on `arm64` are comparable to or faster than `x86_64` due to optimized instruction caching in Graviton2.

```bash
# Configure function architecture via AWS CLI:
aws lambda update-function-configuration \
  --function-name orders-service \
  --architectures arm64
```

> [!IMPORTANT] Docker Build Architecture Matching
> When using `arm64`, your container image **must** be compiled for `linux/arm64`. Pushing an `x86_64` image to an `arm64` Lambda function fails immediately with:
> `Runtime.ExitError: exec format error`

---

## 4. Eliminating Cold Starts with Provisioned Concurrency

For latency-critical customer-facing APIs where 300 ms – 1 s cold starts are unacceptable, AWS offers **Provisioned Concurrency**.

### How Provisioned Concurrency Works
1. Lambda pre-allocates the requested number of execution environments.
2. Lambda downloads the container blocks and runs the **entire Init phase** (Extension init, Runtime init, and Function init) in advance.
3. The environments remain in a warm, initialized state waiting for invocations.
4. When an invocation arrives, it jumps directly to the handler with **zero Init Duration**.

```bash
# Provision 5 warm execution environments for the 'prod' alias
aws lambda put-provisioned-concurrency-config \
  --function-name orders-service \
  --qualifier prod \
  --provisioned-concurrent-executions 5
```

### Auto Scaling Provisioned Concurrency
Provisioned Concurrency incurs a continuous hourly charge ($0.000004166 per GB-second). To avoid paying for warm instances overnight, attach **Application Auto Scaling**:

```bash
# Register Lambda as a scalable target
aws application-autoscaling register-scalable-target \
  --service-namespace lambda \
  --resource-id function:orders-service:prod \
  --scalable-dimension lambda:function:ProvisionedConcurrentExecutions \
  --min-capacity 1 \
  --max-capacity 20

# Scale based on ProvisionedConcurrencyUtilization (target 70%)
aws application-autoscaling put-scaling-policy \
  --service-namespace lambda \
  --resource-id function:orders-service:prod \
  --scalable-dimension lambda:function:ProvisionedConcurrentExecutions \
  --policy-name target-utilization-70 \
  --policy-type TargetTrackingScaling \
  --target-tracking-scaling-policy-configuration '{
    "TargetValue": 0.7,
    "PredefinedMetricSpecification": {
      "PredefinedMetricType": "LambdaProvisionedConcurrencyUtilization"
    }
  }'
```

---

## 5. Practical Cold-Start Reduction Checklist

1. **Move Heavy Imports Inside Handlers Conditionally**: If a heavy library (e.g., `pandas`, `boto3` DynamoDB resource) is only used on 5% of execution paths, import it lazily inside the handler rather than at the top of the file.
2. **Reuse Global Connections**: Keep database connection pools and HTTP sessions declared globally outside the handler function so warm invocations reuse existing sockets.
3. **Right-Size Memory**: Benchmark your function at 1,769 MB to take advantage of dedicated vCPU allocation during cold-start imports.
4. **Compile Native Dependencies**: Use modern language versions (Python 3.13, Node.js 22) that feature faster import compilation.
