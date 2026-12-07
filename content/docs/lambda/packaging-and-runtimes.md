---
title: "Packaging Lambda container images: Base images, RIC, RIE, and multi-stage builds"
description: Complete guide to packaging containers for AWS Lambda. Learn the difference between AWS base images and custom Linux distributions, how to embed the Runtime Interface Client (RIC), how to test locally with the Runtime Interface Emulator (RIE), and how to avoid Docker Buildx manifest rejections.
sidebar:
  order: 3
  label: "Packaging & Runtimes"
atlas:
  type: lesson
  status: locally-tested
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-23
  level: intermediate
  environment: local
  services: [Lambda, ECR]
  tested_with:
    - AWS CLI 2.41.2
    - Docker 29.10.0 with Buildx 0.39.1
    - Podman 6.1.3
  competencies:
    - lambda.images.requirements
    - lambda.runtime.api-internals
  references:
    - title: Create a Lambda function using a container image
      url: https://docs.aws.amazon.com/lambda/latest/dg/images-create.html
    - title: AWS Lambda base images for containers
      url: https://docs.aws.amazon.com/lambda/latest/dg/runtimes-images.html
    - title: Testing Lambda container images locally with RIE
      url: https://docs.aws.amazon.com/lambda/latest/dg/cmr-building-images.html
---

To execute successfully on AWS Lambda, a container image must satisfy two strict runtime requirements:
1. It must execute on the architecture configured for the function (`x86_64` or `arm64`).
2. It must communicate with the Lambda Runtime API HTTP endpoint.

You can package Lambda container images using two distinct approaches: **AWS-provided base images** or **custom Linux base images**.

---

## 1. Approach A: AWS-Provided Base Images

AWS publishes pre-configured base images on Amazon ECR Public for major language runtimes (Python, Node.js, Java, .NET, Go, Ruby). These images include:
- The Linux base operating system (Amazon Linux 2023).
- The language runtime and standard libraries.
- The **Runtime Interface Client (RIC)** and **Runtime Interface Emulator (RIE)** pre-installed.
- The standard entrypoint script `/lambda-entrypoint.sh`.

### Dockerfile Pattern with AWS Base Image
```dockerfile
# Multi-stage build for a Python 3.13 Lambda container
FROM public.ecr.aws/lambda/python:3.13 AS builder

WORKDIR /var/task

# Install dependencies into /var/task
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt --target /var/task

# Final runtime image
FROM public.ecr.aws/lambda/python:3.13

# Copy dependencies and application code
COPY --from=builder /var/task /var/task
COPY app.py /var/task/

# Set handler function (file_name.function_name)
CMD ["app.handler"]
```

In AWS base images:
- `ENTRYPOINT` defaults to `/lambda-entrypoint.sh`.
- `CMD` specifies the handler location (e.g. `app.handler`).
- Working directory is set to `/var/task`.

---

## 2. Approach B: Custom Linux Base Images & Runtime Interface Client (RIC)

If your workload requires a specific Linux distribution (Debian, Alpine, Ubuntu, Wolfi) or specialized system dependencies (e.g., custom FFmpeg, OpenCV, LibreOffice):
- You must install the appropriate **AWS Lambda Runtime Interface Client (RIC)** for your language.
- The RIC acts as an adapter between the Lambda Runtime HTTP API and your handler code.

### Dockerfile Pattern: Alpine Linux with Python RIC
```dockerfile
FROM python:3.13-alpine AS build-stage

# Install build tools required to compile native RIC extensions
RUN apk add --no-cache \
    build-base \
    libtool \
    autoconf \
    automake \
    libexecinfo-dev \
    cmake

WORKDIR /function

# Install the Runtime Interface Client and application dependencies
RUN pip install --target /function awslambdaric

# Runtime stage
FROM python:3.13-alpine

WORKDIR /function

# Copy installed RIC and app code
COPY --from=build-stage /function /function
COPY app.py /function/

# Entrypoint invokes the Python RIC pointing to your handler
ENTRYPOINT [ "/usr/local/bin/python", "-m", "awslambdaric" ]
CMD [ "app.handler" ]
```

---

## 3. Local Testing with the Runtime Interface Emulator (RIE)

Because Lambda functions interact via the Runtime API rather than listening on an HTTP port, testing them locally requires the **AWS Lambda Runtime Interface Emulator (RIE)**.

The emulator starts an HTTP server on port `8080` that translates standard HTTP POST requests into Lambda invocation events.

### Installing and Running RIE Locally
1. Download the emulator binary:
   ```bash
   mkdir -p ~/.aws-lambda-rie && \
   curl -Lo ~/.aws-lambda-rie/aws-lambda-rie https://github.com/aws/aws-lambda-runtime-interface-emulator/releases/latest/download/aws-lambda-rie && \
   chmod +x ~/.aws-lambda-rie/aws-lambda-rie
   ```

2. Run your container image with the emulator mounted:
   ```bash
   docker run -d -p 9000:8080 \
     -v ~/.aws-lambda-rie/aws-lambda-rie:/aws-lambda-rie \
     --entrypoint /aws-lambda-rie \
     my-lambda-image:v1 /usr/local/bin/python -m awslambdaric app.handler
   ```

3. Trigger an invocation using `curl`:
   ```bash
   curl -X POST "http://localhost:9000/2015-03-31/functions/function/invocations" \
     -H "Content-Type: application/json" \
     -d '{"order_id": "ORD-1234", "amount": 99.50}'
   ```

**Response**:
```json
{"status": "processed", "order_id": "ORD-1234"}
```

---

## 4. Avoiding Docker Buildx Manifest Rejections

A critical pitfall when building Lambda images with modern Docker (Docker 24+ / Buildx 0.10+) is the **attestation manifest failure**.

### The Root Cause
By default, `docker build` with Buildx attaches provenance attestations and SBOM metadata. This creates an **OCI Image Index** containing:
1. The target architecture manifest (`linux/amd64`).
2. An attestation manifest targeting platform `unknown/unknown`.

When you push this index to Amazon ECR and run `aws lambda create-function` or `update-function-code`, the Lambda control plane rejects the image with:
```
InvalidParameterValueException: The image manifest, config or layer media type 
for the source image ... is not supported.
```

### The Fix: Disable Provenance
Always pass `--provenance=false` when building Lambda container images:
```bash
docker build \
  --platform linux/amd64 \
  --provenance=false \
  -t 111122223333.dkr.ecr.eu-west-2.amazonaws.com/orders-fn:v1 .
```

This guarantees that Docker pushes a clean, single **OCI Image Manifest** (`application/vnd.oci.image.manifest.v1+json`) without auxiliary `unknown/unknown` platforms.

---

## 5. Multi-Stage Build Optimization Best Practices

| Best Practice | Implementation | Technical Reason |
| :--- | :--- | :--- |
| **Separate Builder Stage** | `FROM python AS builder` $\rightarrow$ `FROM python:slim` | Keeps compilers, headers, and build tools out of the production image. |
| **Strip Cache Dirs** | `pip install --no-cache-dir`, `npm prune --production` | Eliminates unused tarballs, reducing block table metadata size. |
| **Order by Volatility** | `COPY requirements.txt .` then `RUN pip` then `COPY app.py` | Maximizes Docker layer cache hits during CI builds. |
| **Pin Base Digest** | `FROM public.ecr.aws/lambda/python:3.13@sha256:...` | Guarantees reproducible builds and defends against upstream supply chain poisoning. |
