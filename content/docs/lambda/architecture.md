---
title: "AWS Lambda container architecture: Execution environments, Firecracker, and the Runtime API"
description: Master the internal execution model of AWS Lambda container images. Understand the Init, Invoke, and Shutdown phases, Firecracker microVM sparse chunk caching, and the HTTP Runtime API communication loop.
sidebar:
  order: 2
  label: "Architecture & Runtime API"
atlas:
  type: lesson
  status: locally-tested
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-23
  level: intermediate
  environment: local
  services: [Lambda]
  tested_with:
    - AWS CLI 2.41.2
    - AWS Lambda Runtime API 2018-06-01
    - Docker 29.10.0 with Buildx 0.39.1
  competencies:
    - lambda.concepts.when-images
    - lambda.runtime.api-internals
  references:
    - title: AWS Lambda execution environment lifecycle
      url: https://docs.aws.amazon.com/lambda/latest/dg/runtimes-context.html
    - title: AWS Lambda custom runtime specifications
      url: https://docs.aws.amazon.com/lambda/latest/dg/runtimes-api.html
    - title: Firecracker lightweight virtualization
      url: https://firecracker-microvm.github.io/
---

When AWS Lambda executes a container image, it does not run a standard Docker daemon, nor does it pull the full uncompressed container image before launching.

Instead, Lambda combines **Firecracker MicroVM isolation**, **on-demand deterministic block streaming from Amazon ECR**, and an **HTTP-based Runtime API protocol** to deliver millisecond-scale serverless execution for images up to 10 GB.

---

## 1. The Execution Environment Lifecycle

Every Lambda invocation executes inside an isolated **execution environment** hosted within a dedicated Firecracker MicroVM. The lifecycle consists of three distinct phases:

```mermaid
sequenceDiagram
    autonumber
    participant AWS as Lambda Control Plane
    participant VM as Firecracker MicroVM
    participant App as Container Runtime (Handler)

    Note over AWS,VM: 1. Init Phase (Cold Start)
    AWS->>VM: Allocate MicroVM & Stream Manifest
    VM->>App: Launch Entrypoint & Extension Init
    App->>App: Runtime Init & Static Code Evaluation
    
    Note over AWS,App: 2. Invoke Phase (Warm Execution)
    App->>VM: GET /runtime/invocation/next
    AWS->>App: Deliver Event Payload & RequestId
    App->>App: Execute Handler Function
    App->>VM: POST /runtime/invocation/{id}/response
    
    Note over AWS,VM: 3. Shutdown Phase (Environment Reaped)
    AWS->>App: Send SIGTERM to Extensions & Runtime
    App-->>AWS: Flush Telemetry & Buffers
    AWS->>VM: Terminate MicroVM
```

### Phase 1: The Init Phase (Cold Start)
The Init phase occurs when a new execution environment is provisioned (a "cold start"), when Provisioned Concurrency pre-warms environments, or ahead-of-time when a function version is published with **Lambda SnapStart** enabled (supported for container images as of September 2, 2026). It is capped at a maximum of **10 seconds** by default:
1. **Extension Init**: Starts registered external extensions (monitoring agents, telemetry forwarders).
2. **Runtime Init**: Executes the container entrypoint and runtime bootstrap script.
3. **Function Init**: Evaluates static imports, establishes database connection pools, and parses global configuration.

When SnapStart is configured for container images, Lambda executes this Init phase ahead of time when publishing a version, freezes the MicroVM memory and disk, and caches the encrypted snapshot across a multi-AZ tier. On client invocations, Lambda resumes the microVM from the cached snapshot in sub-second time, bypassing the synchronous Init overhead entirely.

> [!WARNING] Init Phase Timeout Risk
> If static imports, network handshakes, or global initializations take longer than 10 seconds, Lambda terminates the execution environment before the handler function is ever called, emitting an `Init: Timeout` error in CloudWatch logs. When using SnapStart, an initialization exceeding 10 seconds causes the `PublishVersion` call itself to fail.

### Phase 2: The Invoke Phase
Once initialization succeeds, Lambda enters the **Invoke loop**. The container's runtime client queries the local Runtime API endpoint for the next event:
- If invocations arrive continuously while an environment is active, Lambda reuses the warm environment without re-running the Init phase.
- Multiple invocations are **strictly sequential**; an execution environment never processes concurrent requests simultaneously. Each concurrent request triggers an independent execution environment.

### Phase 3: The Shutdown Phase
When an execution environment receives no traffic over an idle period (typically 5 to 15 minutes, managed dynamically by the Lambda control plane) or during a deployment update:
- Lambda sends a `SIGTERM` signal to extensions and the runtime process.
- The process is granted a brief window (typically 300 ms to 2 seconds for extensions) to flush logs, close database connections, and terminate cleanly before `SIGKILL` destroys the MicroVM.

---

## 2. Firecracker & Deterministic Block Streaming

A common misconception is that deploying a 5 GB container image to Lambda causes massive multi-second network pull delays on every cold start. 

AWS Lambda solves this through **sparse block fetching**:

```mermaid
flowchart TD
    ECR["Amazon ECR (Image Layers)"] -->|Indexed Artifacts| LStore["Lambda Shared Block Store"]
    LStore -->|Demand-Paged Sparse Blocks| VM["Firecracker MicroVM (Guest OS)"]
    VM -->|dm-snapshot Block Device| FS["Container Root Filesystem (/var/task)"]
    
    style ECR fill:#f9f,stroke:#333,stroke-width:1px
    style LStore fill:#bbf,stroke:#333,stroke-width:1px
    style VM fill:#dfd,stroke:#333,stroke-width:1px
```

1. **Deploy-Time Flattening**: When you invoke `aws lambda update-function-code` pointing to an ECR image, Lambda unpacks and indexes the image layers into a content-addressable block tree.
2. **Chunk-Level Caching**: Individual 512 KiB blocks are cached across the physical host workers.
3. **On-Demand Page-Faulting**: When the Linux kernel inside the MicroVM reads files from `/var/task`, the custom virtual block device fetches *only the specific blocks requested*.
4. **Working Set Efficiency**: Most containerized functions only read 50 MB to 150 MB of libraries during initialization. Consequently, an optimized 5 GB image with a small working set boots in nearly the same duration as a 100 MB image.

---

## 3. The HTTP Runtime API Protocol

Unlike standard HTTP web servers (such as Nginx, Express, or FastAPI) that listen on a public port and accept incoming requests, an AWS Lambda container acts as an **HTTP client**.

The Lambda worker initializes an internal HTTP daemon and exposes its address via the `AWS_LAMBDA_RUNTIME_API` environment variable (typically `127.0.0.1:9001` or link-local equivalent).

The container must execute an infinite polling loop against these endpoints:

### 1. Polling for Work
```http
GET http://${AWS_LAMBDA_RUNTIME_API}/2018-06-01/runtime/invocation/next
```
**Response Headers**:
- `Lambda-Runtime-Aws-Request-Id`: Unique identifier for the invocation (e.g., `8476a536-e9f4-11e8-9b39-7b329e9333fc`).
- `Lambda-Runtime-Deadline-Ms`: Unix epoch millisecond timestamp marking invocation expiration.
- `Lambda-Runtime-Invoked-Function-Arn`: ARN of the invoked function.
- `Lambda-Runtime-Trace-Id`: AWS X-Ray tracing header.

**Response Body**: The JSON payload passed by the caller or event trigger.

### 2. Returning Successful Responses
```http
POST http://${AWS_LAMBDA_RUNTIME_API}/2018-06-01/runtime/invocation/{AwsRequestId}/response
Content-Type: application/json

{"status": "success", "processed_records": 42}
```

### 3. Reporting Handler Execution Errors
If the handler throws an unhandled exception or crashes:
```http
POST http://${AWS_LAMBDA_RUNTIME_API}/2018-06-01/runtime/invocation/{AwsRequestId}/error
Content-Type: application/json

{
  "errorMessage": "Database connection timeout",
  "errorType": "ConnectionError",
  "stackTrace": ["File 'app.py', line 45, in handler..."]
}
```

### 4. Reporting Initialization Failures
If static code fails before entering the invoke loop:
```http
POST http://${AWS_LAMBDA_RUNTIME_API}/2018-06-01/runtime/init/error
Content-Type: application/json

{
  "errorMessage": "Failed to load dynamic library libcrypto.so.3",
  "errorType": "ImportError"
}
```

---

## 4. Compute Resource Allocation & vCPU Scaling

In AWS Lambda, you do not directly configure CPU core counts. Compute power scales **strictly proportional to configured memory**:

| Configured Memory | Equivalent vCPU Allocation | Threading Capabilities | Optimal Workload |
| :--- | :--- | :--- | :--- |
| **128 MB – 512 MB** | ~0.07 – 0.29 vCPU | Single-thread only; fractional CPU time slicing | Lightweight webhooks, simple transforms |
| **1,024 MB** | ~0.58 vCPU | Fractional vCPU; moderate I/O | API endpoints, standard JSON parsing |
| **1,769 MB** | **1.00 Dedicated vCPU** | Full dedicated compute thread | CPU-bound algorithms, cryptography |
| **3,538 MB** | **2.00 Dedicated vCPUs** | True parallel multi-threading (`multiprocessing`) | PDF generation, image manipulation |
| **10,240 MB** (Max) | **6.00 Dedicated vCPUs** | High-throughput multi-core processing | ML inference, heavy data processing |

> [!TIP] The 1,769 MB Sweet Spot
> At **1,769 MB**, Lambda allocates exactly one full dedicated vCPU. Setting memory below 1,769 MB throttles CPU execution cycles, which directly inflates your `Init Duration` and cold-start latency. For performance-critical container functions, benchmarking at 1,769 MB frequently lowers total invocation cost by reducing execution time.

---

## 5. Architectural Trade-offs: Container Images vs. Zip Packages

| Architectural Dimension | Zip Archive Deployment | Container Image Deployment |
| :--- | :--- | :--- |
| **Maximum Uncompressed Size** | 250 MB | **10 GB** (10,240 MB) |
| **Packaging & CI/CD** | Zip packaging tooling, layer linking | Standard `docker build`, OCI images, ECR |
| **Custom System Dependencies** | Requires compiling against Amazon Linux 2023 | Full control over Linux OS packages (apt, apk, dnf) |
| **Local Emulation** | SAM CLI, mock wrappers | Native `docker run` with Runtime Interface Emulator |
| **Multi-Architecture Images** | Selected via console/API architecture setting | **Single architecture only**; multi-manifest rejected |
| **Maximum Execution Timeout** | 15 minutes (900 seconds) standard | 15 minutes (900 seconds) standard |
| **Cold-Start Characteristic** | Faster cold starts on small packages (< 10 MB) | Slightly higher baseline, but flat curve up to 10 GB |
