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

When an invocation request arrives and no idle execution environment is available, AWS Lambda provisions a new environment through a sequence of distinct initialization phases:

```text
+-----------------------------------------------------------------------------------------+
| COLD START OVERHEAD (Reported as Init Duration in CloudWatch)                           |
|                                                                                         |
| 1. MicroVM Sandbox Allocation: Firecracker VM instantiation and kernel boot (~10-30 ms)  |
| 2. Sparse Block Resolution:    Downloads required OCI image chunks from ECR cache      |
| 3. Runtime Bootstrap:          Initializes language runtime (Python, Node.js, JVM)      |
| 4. Static Dependency Loading:  Imports modules, parses AST, runs code outside handler   |
+-----------------------------------------------------------------------------------------+
                                             |
                                             v
+-----------------------------------------------------------------------------------------+
| FUNCTION INVOCATION (Reported as Duration in CloudWatch)                                |
|                                                                                         |
| 5. Handler Execution:          Executes handler logic with event payload                |
+-----------------------------------------------------------------------------------------+
```

In CloudWatch Logs, this appears in the function's `REPORT` line:
```text
REPORT RequestId: 8476a536-e9f4-11e8-9b39-7b329e9333fc
Duration: 12.45 ms    Billed Duration: 449 ms    Memory Size: 1024 MB
Max Memory Used: 48 MB    Init Duration: 436.57 ms
```

- **`Init Duration`**: Time spent in steps 1 through 4. This occurs **only on cold starts**.
- **`Duration`**: Time spent strictly inside your handler function (12.45 ms).
- **Execution Environment Reuse**: Once an invocation completes, Lambda freezes the execution environment. If subsequent invocations arrive while the environment remains warm, steps 1–4 are completely bypassed, resulting in **zero Init Duration**.

---

## 2. Memory Sizing vs. CPU Allocation: Understanding the 1,769 MB Threshold

Lambda does not offer independent CPU sliders. Instead, **CPU allocation scales strictly proportional to configured memory**:
- At **128 MB**: The function receives ~0.07 vCPU (heavily fractional, throttled CPU).
- At **1,769 MB**: The function receives **the exact equivalent of 1.00 full dedicated vCPU**.
- Above **1,769 MB**: The function enters multi-core territory (e.g., 2 vCPUs at ~3,538 MB, up to 6 vCPUs at 10,240 MB).

### Why 1,769 MB Is Not a Universal "Magic Bullet"
It is common for teams to assume that setting memory to 1,769 MB automatically solves all cold-start latency. In reality, the benefit depends entirely on whether your function's initialization is **CPU-bound** or **I/O-bound**:

1. **CPU-Bound Initialization (High Impact):**
   Runtimes like Python, Node.js, and Java spend significant CPU cycles during module import compilation, bytecode evaluation, and native library linking (e.g. `numpy`, `pandas`, `torch`). Below 1,769 MB, fractional CPU cycles throttle this compilation. Increasing memory up to 1,769 MB grants a full vCPU core, reducing `Init Duration` by 3x–7x.
2. **I/O-Bound Initialization (Zero Impact):**
   If static code connects to a remote database, performs TLS handshakes across the internet, or fetches secrets from an external vault, the bottleneck is network latency, not CPU speed. Increasing memory from 512 MB to 1,769 MB will not accelerate a 300ms database handshake.

| Memory Setting | Equivalent vCPU | CPU-Bound Init (e.g., Heavy Python Imports) | I/O-Bound Init (e.g., Network DB Handshake) | Relative Pricing per ms |
| :--- | :--- | :--- | :--- | :--- |
| **256 MB** | ~0.14 vCPU | ~1,850 ms (Throttled) | ~350 ms | Baseline |
| **512 MB** | ~0.29 vCPU | ~890 ms | ~340 ms | 2x |
| **1,024 MB** | ~0.58 vCPU | ~460 ms | ~335 ms | 4x |
| **1,769 MB** | **1.00 full vCPU** | **~240 ms (Full core)** | **~330 ms (Negligible gain)** | **~6.9x** |
| **3,008 MB** | ~1.70 vCPU | ~235 ms (Single-threaded init) | ~330 ms | 11.7x |

> [!TIP] Single-Threaded Initialization Limits
> Most language runtimes (including Python and Node.js) initialize static imports on a **single thread**. Allocating more than 1,769 MB provides additional CPU cores, but because module imports cannot utilize multiple cores simultaneously, allocating beyond 1,769 MB rarely improves `Init Duration`.

---

## 3. Container Package Size & Sparse Block Resolution

A major concern with container images is size: a typical container image can range from 200 MB to several gigabytes.

However, **Lambda container cold starts do not scale linearly with image size**:
- **Sparse Chunk Resolution**: When an image is deployed, Lambda extracts the manifest and splits layer blobs into cryptographically verifiable chunks.
- **On-Demand Block Fetching**: At cold start, the microVM only pulls the specific chunks required to boot the OS and start the application. If your container image is 2 GB but your application binary and imports only touch 80 MB of disk blocks, Lambda only retrieves that 80 MB.
- **Host-Level Caching**: The underlying AWS worker hosts maintain local caches of common base image layers (such as official AWS provided base images).

---

## 4. Cold-Start Elimination: Provisioned Concurrency vs. SnapStart

When millisecond-level SLA guarantees are required, relying on on-demand cold starts is insufficient:

| Feature | Supported Package Types | Mechanism | Cost Model |
| :--- | :--- | :--- | :--- |
| **Provisioned Concurrency** | **Container Images** AND Zip packages | Pre-warms requested execution environments; runs complete Init phase in advance. | Hourly fee ($0.000004166/GB-s) while provisioned |
| **Lambda SnapStart** | **Zip packages only** (Java, Python, .NET) | Takes a Firecracker snapshot of initialized memory and caches it for rapid resume. | No additional fee for snapshot restoration |

> [!NOTE] SnapStart Container Compatibility
> While AWS Lambda SnapStart provides near-zero cold starts via Firecracker VM memory snapshots, it is **currently restricted to zip-packaged functions**. For container images, **Provisioned Concurrency** remains the official AWS mechanism for eliminating cold starts.

---

## 5. Invocation Timeout Quotas: Standard vs. Managed Instances

Understanding timeout ceilings prevents premature termination:

- **Standard Lambda Invocations**: Hard limit of **15 minutes (900 seconds)** per invocation across synchronous and asynchronous invocations.
- **AWS Lambda Managed Instances (LMI)**:
  - **Asynchronous & Event Source Mappings (ESM)**: Supports extended execution up to **90 minutes (5,400 seconds)** for long-running batch jobs and asynchronous pipelines (e.g. Amazon SQS processing).
  - **Synchronous Invocations on LMI**: Capped at **30 minutes (1,800 seconds)**.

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
