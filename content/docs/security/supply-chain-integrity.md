---
title: SBOMs, provenance and container signatures
description: Separate a software inventory from vulnerability scanning, build provenance, cryptographic signatures and deployment policy.
sidebar:
  order: 4
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: intermediate
  environment: conceptual
  competencies:
    - security.supply-chain.enforce
    - security.supply-chain.verify
    - security.images.scan
    - security.images.pin
  references:
    - title: Syft supported scan targets
      url: https://oss.anchore.com/docs/guides/sbom/scan-targets/
    - title: Finch image commands
      url: https://runfinch.com/docs/cli-reference/finch_image/
    - title: Finch save command
      url: https://runfinch.com/docs/cli-reference/finch_save/
    - title: SPDX JSON output with Syft
      url: https://oss.anchore.com/docs/guides/sbom/formats/
    - title: Sigstore Cosign signing with blobs
      url: https://docs.sigstore.dev/cosign/signing/signing_with_blobs/
    - title: Sigstore Cosign signature verification
      url: https://docs.sigstore.dev/cosign/verifying/verify/
    - title: Amazon ECR image signing
      url: https://docs.aws.amazon.com/AmazonECR/latest/userguide/image-signing.html
    - title: Amazon EKS image verification
      url: https://docs.aws.amazon.com/eks/latest/userguide/image-verification.html
  known_limitations:
    - Examples distinguish a locally signed release statement from an OCI image signature or a production build-provenance attestation.
    - The linked local supply-chain verification exercise does not configure vulnerability policy or enforce an admission decision in ECS or EKS; Kubernetes admission enforcement is covered separately in the local image admission practice.
---

Software supply-chain evidence answers several different questions. A package inventory can help a team understand what is in an image; a vulnerability scanner compares package data with an advisory source; provenance describes how an artifact was built; a signature can bind bytes to a signing identity; and an enforcement point can decide whether a workload is allowed to run. These mechanisms support each other, but one is not a substitute for the others.

## Keep the claims separate

| Evidence | What it can support | What it does not establish by itself |
|---|---|---|
| **SBOM** | Which components a particular tool identified in a particular artifact | That the inventory is complete, that every component is vulnerable or safe, or that the image came from an approved source |
| **Vulnerability scan** | Whether identified components match advisories in a particular database at a particular time | That no vulnerabilities exist, that the component is reachable, or that the deployed bytes match the scanned artifact |
| **Image digest** | A content-addressed identifier for specific image data | Who built or approved that data |
| **Provenance attestation** | A statement about source, builder and build process, if its predicate and signer are trusted | That the software is safe or that a runtime enforced the statement |
| **Signature** | That a signed payload verifies under a public key or identity | That the signer is trustworthy, that the payload's claims are true, or that deployment is blocked when verification fails |
| **Admission or deployment policy** | Whether a specified enforcement point accepts a workload under configured rules | That every path into the environment is covered or that the policy itself is correct |

An SBOM's usefulness depends on its subject and coverage. Generate it from the built image you intend to release, record the tool version and image identifier, and inspect whether expected operating-system and language packages appear. A source-directory inventory may differ from the contents of the final image. A clean vulnerability report can still reflect missing package data, a stale advisory database or an unscanned platform-specific manifest.

## Bind evidence to the artifact

Use a content-addressed image identifier for release identity. A tag is a convenient label, but it may move. Runtime identifiers have different meanings: depending on the Docker image store and version, Docker's image `Id` may be the image configuration digest (legacy graphdriver) or the OCI image index/manifest digest (containerd image store), while Finch displays an OCI digest. Record the exact field and runtime; do not compare those values as if they were interchangeable or call one a registry manifest digest unless the output says so. When a release statement includes the image identifier and a digest of the SBOM, verify that the statement's signature covers those exact fields and that the verifier checks the expected key or signing identity.

The linked local exercise signs a small release statement with a temporary Cosign key. That demonstrates cryptographic integrity and verification mechanics. Because the learner creates the key, it does **not** establish trust in a publisher, a protected build system or an organization. It is also a detached signature over a statement, not an OCI signature attached to the image itself. Production systems need an independently managed trust root and a policy at the actual deployment boundary.

For AWS, Container Atlas already discusses [ECR signing with AWS Signer and Notation](/ecr/image-scanning-and-compliance/) and [image verification on EKS](/architecture/container-platform-flow/). Those service integrations have their own identity, signature-storage and policy configuration. Do not infer AWS verification from this local exercise.

## Put the policy at the deployment boundary

Imagine the approved publisher signed digest A, but a deployment resolves its tag to digest B. A signature for digest A cannot authorize different image content. Define the subject, allowed signer and applicable workloads before writing the policy. Verify the identity the policy expects on a release you intend to permit, then check that a different digest or untrusted signer is rejected. A warning-mode result is an observation and audit-mode policies can still allow the workload to run.

List your deployment entry points and test whether each is covered. Document how a reviewer can tell which rule denied a deployment, and how a time-limited exception is approved. Use [the image admission practice](/practices/container-image-admission/) to compare a known allowed artifact with a nonconforming one.

Continue with [Verify an image inventory and release signature locally](/practices/supply-chain-verification/). It uses a repository sample and local tools; no AWS resources are created.
