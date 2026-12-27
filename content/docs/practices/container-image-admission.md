---
title: Enforce signed-image policy at Kubernetes admission
description: Configure a local Kyverno ImageValidatingPolicy, accept a signed image, reject an unsigned image, and inspect the policy scope and failure behavior.
sidebar:
  order: 26
atlas:
  type: practice
  status: locally-tested
  reviewed_by: [Roslaan001]
  verified_by: [Roslaan001]
  last_reviewed: 2026-12-27
  level: advanced
  environment: local
  services: [Kubernetes, Kyverno, Container images]
  competencies:
    - security.supply-chain.enforce
    - security.supply-chain.verify
    - kubernetes.security.rbac
  tested_with:
    - kind v0.33.0, Kubernetes v1.37.0, Kyverno v1.20.0, kubectl v1.37.0, rootless Podman 6.2.1 on Fedora Linux 45 x86_64
  execution_evidence:
    - path: evidence/container-image-admission/2026-12-26-local-run.md
      date: 2026-12-26
    - path: evidence/container-image-admission/2026-12-27.md
      date: 2026-12-27
  references:
    - title: Amazon EKS image signature verification
      url: https://docs.aws.amazon.com/eks/latest/userguide/image-verification.html
    - title: Kyverno ImageValidatingPolicy
      url: https://kyverno.io/docs/policy-types/image-validating-policy/
    - title: Kyverno test image fixtures and keys
      url: https://github.com/kyverno/test-images/tree/main/cosign
    - title: kind quick start
      url: https://kind.sigs.k8s.io/docs/user/quick-start/
  known_limitations:
    - Uses Kyverno's public test images and test signing key to exercise generic admission behavior; the key is not a production trust root and the result does not verify AWS Signer, ECR, or publisher provenance.
    - Finch's experimental kind provider was attempted with the available Finch client and nerdctl 2.0.3 but failed before cluster startup in Finch's OCI port-mapping hook. The validated path used Podman; Finch support is not claimed.
    - The policy applies only to Pod CREATE/UPDATE requests for the named public test-image repository. It does not cover other registries, custom resources, every workload submission path, or pre-existing Pods.
    - Verified locally on 2026-12-26 and 2026-12-27 with rootless Podman 6.2.1, kind v0.33.0, and Kyverno v1.20.0 (see evidence/container-image-admission/); EKS admission documentation was rechecked on 2026-12-26.
    - This is a self-assessed exercise. Container Atlas does not receive the learner's output or independently verify competency.
  assessment:
    mode: practical
    objective: Demonstrate and reason about an image-signature decision at the Kubernetes admission boundary.
    task: |
      Start the disposable local cluster, install Kyverno, complete the ImageValidatingPolicy, and use server-side dry-run Pod requests to show one signed test image accepted and one unsigned image rejected. Explain the trusted key, policy scope, failure behavior, and what this local evidence cannot establish about an AWS deployment.
    acceptance_criteria:
      - Record kind, Kubernetes, Kyverno, and local runtime versions and retain the policy YAML used for the test.
      - Show that a signed fixture's server-side Pod creation request is admitted without creating a persistent Pod.
      - Show that the unsigned fixture is rejected by the Kyverno admission policy, and preserve the denial message.
      - Explain the configured signature trust root, image-reference match, operations and resources in scope, and webhook failure policy.
      - Distinguish generic local policy evidence from AWS Signer/ECR integration, build provenance, publisher identity, and enforcement outside this policy's match scope.
      - Delete the named local cluster and verify that its kind containers and context are gone; retain no private signing key or credentials.
    evidence: command-output
    evaluation: self-assessed
  lab:
    tier: local
    duration_minutes: 35
    prerequisites:
      - kind v0.33.0 or compatible, kubectl, Docker or Podman, curl, and sha256sum
      - A local container runtime with at least 4 GiB of memory available for a disposable single-node Kubernetes cluster
      - Internet access to download the pinned kind, Kyverno, and public test-image artifacts
    resources:
      - One disposable local kind control-plane container and a single-node Kubernetes cluster named atlas-image-admission
      - Kyverno v1.20.0 admission controller and required supporting components
    cleanup:
      automated: true
      verify_command: ./labs/container-image-admission/verify-cleanup.sh
---

This exercise tests a real Kubernetes admission decision locally. A signed image should pass a server-side Pod create request; an unsigned image from the same repository should be denied. The request uses server-side dry-run, so it does not start a workload.

## Boundary and safety

The exercise uses Kyverno's public Cosign test fixtures and a public test key. That key is useful for learning the verification mechanics; it is not a production trust root. This local run does not configure AWS Signer, ECR managed signing, the AWS Signer Kyverno plugin, or an EKS cluster. AWS documents the EKS integrations separately using Gatekeeper with Ratify or Kyverno plus the corresponding AWS Signer plugin and Notation trust configuration.

The lab creates **US$0 in AWS resources**. It downloads a pinned kind node image and Kyverno release to your local machine. The single-node cluster uses a privileged container runtime to host Kubernetes; do not use a production Docker/Podman context, and remove the named cluster when finished. The currently tested runtime is rootless Podman. The Finch kind provider is experimental and failed to create the API-server container with the available Finch build because its OCI port-mapping hook panicked; use Docker or Podman for this exercise until that compatibility issue is resolved.

## Start the isolated cluster

Clone Container Atlas and run the commands from its repository root. Create the cluster and install Kyverno:

~~~console
$ ./labs/container-image-admission/setup.sh
~~~

The script refuses to reuse a cluster with the exercise's name, pins the kind node image by digest, verifies the Kyverno manifest checksum, installs Kyverno with server-side apply, and waits for its admission controller to become ready. The first run downloads several hundred megabytes of container images.

## Configure image admission

Copy the policy starter file and complete its TODOs:

~~~console
$ cp labs/container-image-admission/admission-policy.template.yaml labs/container-image-admission/admission-policy.yaml
~~~


The starter already gives you the public test key. Decide which Pod requests and image references the policy should cover. Configure the policy so that the signed fixture passes while missing or invalid signatures fail closed. Read the Kyverno [ImageValidatingPolicy documentation](https://kyverno.io/docs/policy-types/image-validating-policy/) before applying it.

Apply your completed policy:

~~~console
$ kubectl --context kind-atlas-image-admission apply -f labs/container-image-admission/admission-policy.yaml
~~~

## Test the admission decision

Confirm `kind-atlas-image-admission` is your active `kubectl` context (`kubectl config use-context kind-atlas-image-admission`), then run the included verifier. It checks the active context, submits server-side dry-run requests for the signed and unsigned fixtures, checks the policy's configured failure behavior, and verifies that the unsigned image was rejected by the expected policy message:

~~~console
$ ./labs/container-image-admission/verify-admission.sh
~~~

Review the policy and decision evidence. State which registries, repositories, image references, Kubernetes resources, and operations are covered. Explain what happens if Kyverno's webhook cannot respond, and identify deployment paths that bypass this particular Pod CREATE/UPDATE check. The verifier does not treat a local decision as evidence of AWS integration or production publisher trust.

## Clean up

Delete only the named local kind cluster and confirm cleanup:

~~~console
$ ./labs/container-image-admission/cleanup.sh
$ ./labs/container-image-admission/verify-cleanup.sh
~~~

The exercise is self-assessed. It does not send evidence to Container Atlas or automatically set your competency status.
