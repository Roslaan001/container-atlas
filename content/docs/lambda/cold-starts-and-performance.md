---
title: "AWS Lambda cold starts & performance: Memory allocation, Graviton, SnapStart, and Provisioned Concurrency"
description: Master the performance characteristics of Lambda container images. Understand cold-start mechanics, how memory configuration dictates dedicated vCPU allocation, x86_64 versus arm64 Graviton benchmarks, and how to eliminate cold starts with SnapStart and Provisioned Concurrency.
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
    - title: AWS Lambda announces SnapStart for container images
      url: https://aws.amazon.com/about-aws/whats-new/2026/09/aws-lambda-snapstart-container-images/
    - title: Operating Lambda - Performance optimization
      url: https://docs.aws.amazon.com/lambda/latest/dg/best-practices.html
    - title: Configuring provisioned concurrency
      url: https://docs.aws.amazon.com/lambda/latest/dg/configuration-concurrency.html
    - title: Reducing cold-start latency with AWS Lambda SnapStart
      url: https://docs.aws.amazon.com/lambda/latest/dg/snapstart.html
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

## 4. Architecture Selection: x86_64 vs. arm64 (Graviton2)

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

## 5. Cold-Start Elimination: Lambda SnapStart vs. Provisioned Concurrency

When millisecond-level SLA guarantees are required, relying on standard on-demand cold starts is insufficient. AWS provides two enterprise mechanisms to eliminate cold-start latency:

| Dimension | AWS Lambda SnapStart | Provisioned Concurrency |
| :--- | :--- | :--- |
| **Supported Packaging** | **Container Images** AND Zip packages | **Container Images** AND Zip packages |
| **Supported Runtimes** | Java 11+, Python 3.12+, .NET 8+, and Custom runtimes via RIC | All supported Lambda runtimes and custom containers |
| **Underlying Mechanism** | Firecracker MicroVM memory/disk snapshot taken at publish time; restored on invoke | Pre-warms live execution environments and keeps runtime active 24/7 |
| **Startup Latency** | **Sub-second** (typically 100 ms – 200 ms restore time) | **Zero cold start** (immediate handler invocation) |
| **Idle Cost** | **US$0.00** (Zero idle infrastructure fee) | Continuous hourly fee ($0.000004166/GB-s) per provisioned environment |
| **Scaling Dynamics** | Automatically scales to burst concurrency limits from cached snapshots | Fixed provisioned pool; overflows spill over to standard cold starts unless auto-scaled |
| **Version Binding** | Requires published function version or alias | Requires published function version or alias |

---

### Deep Dive: Lambda SnapStart for Container Images

Prior to September 2, 2026, SnapStart supported only zip archives. With the general availability of **SnapStart for functions packaged as container images**, AWS eliminated the trade-off between large container dependencies (up to 10 GB) and sub-second startup latency.

#### 1. Supported Base Images and Custom Runtimes
SnapStart supports container images built from:
- **AWS Managed Base Images**:
  - Java: `java11`, `java17`, `java21`
  - Python: `python3.12`, `python3.13`
  - .NET: `dotnet8`, `dotnet9`
- **Custom Base Images & Runtimes**: Supported on any Linux container image (e.g. Alpine, Debian, Ubuntu) that bundles the **AWS Lambda Runtime Interface Client (RIC)** and exposes runtime snapshot lifecycle hooks.

#### 2. The Snapshot Lifecycle
When you deploy a container image and publish a function version, Lambda choreographs the snapshot lifecycle ahead of time:

```mermaid
sequenceDiagram
    autonumber
    participant Dev as CI/CD Pipeline
    participant AWS as Lambda Control Plane
    participant VM as Firecracker MicroVM
    participant App as Container Application

    Note over Dev,AWS: Phase 1: Snapshot Creation (At Version Publish)
    Dev->>AWS: PublishVersion(my-func)
    AWS->>VM: Launch MicroVM & Mount Container Blocks
    VM->>App: Execute Extension & Runtime Init
    VM->>App: Execute Static Code & Dependency Imports
    App->>VM: Signal Ready (beforeCheckpoint hook)
    VM->>AWS: Freeze MicroVM State
    AWS->>AWS: Persist Encrypted Memory & Disk Snapshot to Multi-AZ Cache

    Note over AWS,App: Phase 2: Rapid Resume (On Client Invocations)
    Dev->>AWS: InvokeFunction(my-func:prod)
    AWS->>VM: Restore MicroVM from Cached Snapshot (< 200 ms)
    VM->>App: Trigger afterRestore Lifecycle Hook
    App->>App: Re-seed CSPRNG & Re-establish Sockets
    AWS->>App: Deliver Event & Execute Handler
```

1. **Ahead-of-Time Initialization**: When you call `aws lambda publish-version`, Lambda spins up an ephemeral Firecracker MicroVM, mounts the container layers, and executes the entire initialization phase (`Init Duration`).
2. **Snapshot Persistence**: Once initialization completes, Firecracker pauses the MicroVM, takes an encrypted snapshot of both the memory state and disk state, and stores it in a low-latency multi-AZ snapshot cache.
3. **Sub-Second Restoration**: When subsequent invocations arrive, Lambda resumes execution directly from the cached snapshot. Image layer downloading, runtime boot, and module compilation are completely eliminated from the synchronous invocation path, dropping startup latency by up to 90%.

```bash
# Enable SnapStart on a container image function:
aws lambda update-function-configuration \
  --function-name orders-service \
  --snap-start ApplyOn=PublishedVersions

# Publish a version to trigger snapshot creation:
aws lambda publish-version \
  --function-name orders-service \
  --description "v1 with SnapStart enabled"
```

#### 3. Uniqueness and Determinism Considerations
Because dozens or hundreds of concurrent execution environments can be restored from the **exact same memory snapshot**, state that was initialized prior to the snapshot is identical across all resumed instances. Developers must address:

1. **Cryptographic Randomness (CSPRNG Uniqueness)**:
   Pseudo-random number generators seeded during initialization will produce identical sequences across restored environments unless re-seeded.
   - Modern AWS-managed base images automatically re-seed system entropy pools (such as `/dev/urandom` and OpenSSL RNG) upon restore.
   - For custom containers, ensure application-level seeds are regenerated inside the `afterRestore` runtime hook.
2. **Ephemeral Identity & STS Tokens**:
   Do not fetch AWS Security Token Service (STS) temporary credentials or IAM session tokens during static initialization. If cached in the snapshot, multiple instances will share the same credential lifecycle, which will eventually expire simultaneously across all resumed environments. Retrieve credentials lazily inside the handler.
3. **Network Sockets & Database Connection Pools**:
   TCP sockets and database connections established prior to snapshotting become stale or severed when the snapshot is restored. Connection pools should either:
   - Be initialized lazily upon the first request inside the handler function.
   - Register an `afterRestore` lifecycle hook to validate socket health or reconnect to downstream databases.

#### 4. SnapStart Limitations
- **Published Versions Only**: SnapStart cannot be applied to the mutable `$LATEST` version. It operates strictly on published numeric versions (e.g. `:1`, `:2`) or aliases that point to published versions.
- **Ephemeral Storage (`/tmp`)**: Data written to `/tmp` during the initialization phase is captured in the snapshot and restored to all instances.
- **Regional Availability**: Supported in all commercial AWS regions with the exception of Asia Pacific (New Zealand) and Asia Pacific (Taipei).
- **Concurrency Compatibility**: Cannot be enabled simultaneously with Provisioned Concurrency on the exact same version/alias (SnapStart provides near-instantaneous scaling without the ongoing hourly commitment of Provisioned Concurrency).

#### 5. SnapStart Pricing
- **Zero Snapshot Fee**: There is no charge for taking, storing, or caching SnapStart snapshots.
- **Duration Billing**: Invocations running on SnapStart are billed at standard Lambda duration rates. When an environment is restored, the time spent restoring the snapshot (reported as `Restore Duration` in CloudWatch) is billed in 1 ms increments (minimum 1 ms).

---

### Eliminating Cold Starts with Provisioned Concurrency

For workloads requiring strict **0 ms Init latency** (bypassing even the ~150 ms SnapStart restore phase) or runtimes not yet migrated to SnapStart, AWS offers **Provisioned Concurrency**.

#### How Provisioned Concurrency Works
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

#### Auto Scaling Provisioned Concurrency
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

## 6. Invocation Timeout Quotas: Standard vs. Managed Instances

Understanding timeout ceilings prevents premature termination:

- **Standard Lambda Invocations**: Hard limit of **15 minutes (900 seconds)** per invocation across synchronous and asynchronous invocations.
- **AWS Lambda Managed Instances (LMI)**:
  - **Asynchronous & Event Source Mappings (ESM)**: Supports extended execution up to **90 minutes (5,400 seconds)** for long-running batch jobs and asynchronous pipelines (e.g. Amazon SQS processing).
  - **Synchronous Invocations on LMI**: Capped at **30 minutes (1,800 seconds)**.

---

## 7. Practical Cold-Start Reduction Checklist

1. **Leverage SnapStart on Container Images**: For Java 11+, Python 3.12+, and .NET 8+ container images, enable SnapStart on published versions to reduce cold-start latency from seconds to under 200 ms without paying idle concurrency fees.
2. **Move Heavy Imports Inside Handlers Conditionally**: If a heavy library (e.g., `pandas`, `boto3` DynamoDB resource) is only used on 5% of execution paths, import it lazily inside the handler rather than at the top of the file.
3. **Reuse Global Connections Safely**: Keep database connection pools and HTTP sessions declared globally outside the handler function so warm invocations reuse existing sockets. If using SnapStart, register restore hooks to refresh connections.
4. **Right-Size Memory**: Benchmark your function at 1,769 MB to take advantage of dedicated vCPU allocation during cold-start imports.
5. **Compile Native Dependencies**: Use modern language versions (Python 3.13, Node.js 22) that feature faster import compilation.

