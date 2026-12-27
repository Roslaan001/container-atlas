---
title: Verify an image inventory and release signature locally
description: Export a local container image, generate and review its SPDX SBOM, sign a release statement, and test that tampering is detected.
sidebar:
  order: 24
atlas:
  type: practice
  services: [Container images, Amazon ECR, Amazon EKS]
  status: locally-tested
  reviewed_by: [Roslaan001]
  verified_by: [Roslaan001]
  last_reviewed: 2026-12-27
  level: intermediate
  environment: local
  tested_with:
    - Podman 6.2.1, Syft 1.57.2, Cosign v3.1.6, and jq 1.8.2 on Fedora Linux 45 x86_64
    - labs/docker-health-check/ fixture built from docker.io/library/node:22-alpine
  execution_evidence:
    - path: evidence/supply-chain-verification/2026-12-27.md
      date: 2026-12-27
  competencies:
    - security.supply-chain.verify
    - docker.build.images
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
    - title: Cosign signing-config create command
      url: https://github.com/sigstore/cosign/blob/main/doc/cosign_signing-config_create.md
  known_limitations:
    - Docker and Finch report identifiers with different meanings. Record the exact runtime field; do not assume it is a configuration digest or registry manifest digest.
    - A learner-generated key proves only that the local public key verifies the signature. It does not establish an organization's trust in the signer or build provenance.
    - Syft inventories components but does not perform vulnerability analysis; findings depend on the scanned image and catalogers available in the installed version.
    - The local-only Cosign commands below create a bundle without a transparency-log entry. They do not provide public timestamping or transparency auditability.
    - Verified locally on 2026-12-27 with Podman 6.2.1, Syft 1.57.2, and Cosign v3.1.6 (evidence/supply-chain-verification/2026-12-27.md); the earlier Docker 29.10.0 and 2026-12-14 Finch runs remain summarized in prose.
  assessment:
    mode: practical
    objective: Produce a verifiable local record that binds an image identifier to an SBOM digest, then explain the limits of the evidence.
    task: |
      Build the repository's local Docker health-check sample with Docker or Finch. Export the image, generate an SPDX JSON SBOM from that archive, and inspect the inventory. Create a release statement that records the runtime-reported image identifier and exact field, the SBOM SHA-256, the sample source revision and tool versions. Sign the statement with a temporary Cosign key, verify it, then change one field and prove verification fails.
    acceptance_criteria:
      - Record the runtime, Syft and Cosign versions, exact build context, and image identifier reported by the runtime.
      - Generate the SBOM from the exported image archive, review expected and unexpected components, and identify one limitation of the inventory.
      - Include the runtime-reported image identifier, its field name, and exact SBOM SHA-256 in the signed release statement, then verify the signature using the corresponding public key and bundle.
      - Change a signed field and show that verification of the modified statement fails.
      - Explain why the learner-created key, runtime-reported identifier, SBOM and valid signature do not prove publisher trust, build provenance, absence of vulnerabilities or deployment enforcement.
      - Keep the private key and generated artifacts out of Git; make no claim of AWS verification or independently demonstrated competency.
    evidence: command-output
    evaluation: self-assessed
---

## Scope and cost

This is an opt-in local exercise using the sample in `labs/docker-health-check/`. It creates **US$0 in AWS resources**. Building may download the sample base image. The signing steps below use a local-only Cosign configuration and do not contact Sigstore's public transparency services. The exercise sends no credentials or private project data to AWS. Keep all generated files in a temporary directory outside the Git checkout.

The workflow supports Docker and Finch. Record the exact versions you use; commands and archive behavior can vary by host, runtime and tool release. Install Syft and Cosign from their official release instructions, and check their CLI help if your version uses a different option. The Docker path was run on Linux x86_64 with rootless Docker Engine 29.10.0, Syft 1.57.2 and Cosign 3.1.6: Syft found 219 packages, the local signature verified, and verification failed after a signed field was changed.

The Finch path was run on Fedora Linux 45 x86_64 on 2026-12-14 with Finch client commit `a7d1a28055983643f2c9f3362d02f3868274fe11`, nerdctl 2.0.3, containerd 2.4.3, runc 1.5.3, Syft 1.57.2 and Cosign 3.1.6. Finch built and exported the sample (an additional rootless container run also served `/health`). Syft generated an SPDX 2.3 inventory with 219 packages. The signed release statement recorded Finch's `images --no-trunc` `IMAGE ID` (`sha256:8b9f73bec73dfe77f21a2d73708440e7b37249040b8c523ca84549122bd6a443`) and the SBOM SHA-256 (`e2844de1169cb3aa2906935f6f8e158bd43b7979bb059915f1067ead073fa43b`). Offline Cosign verification passed; verification failed after changing a signed field. This run was local and does not constitute AWS verification.

## Build and export the sample image

From the repository root, choose one runtime and record its version:

~~~console
$ docker version --format '{{.Client.Version}} / {{.Server.Version}}'
~~~

or:

~~~console
$ finch version
~~~

Create a temporary working directory outside the checkout and capture the current repository revision:

~~~console
$ work_dir="$(mktemp -d)"
$ source_revision="$(git rev-parse HEAD)"
~~~

Keep these commands in the same shell session; later steps use `work_dir` and `source_revision`.

Build the existing sample with the runtime you selected:

~~~console
$ docker build -t atlas-supply-chain-exercise:local -f labs/docker-health-check/Dockerfile labs/docker-health-check
~~~

If that image tag already exists on your machine, choose a unique tag and use it consistently in every step. Do not overwrite or remove an unrelated local image.

For Finch, substitute `finch build`. Inspect the local image and record the `Id` field exactly as the runtime reports it:

~~~console
$ docker image inspect --format '{{.Id}}' atlas-supply-chain-exercise:local
~~~

For Docker, also capture the `RepoDigests` field if present:

~~~console
$ docker image inspect --format 'Id={{.Id}} RepoDigests={{json .RepoDigests}}' atlas-supply-chain-exercise:local
~~~

Record the runtime and field name. Do not assume Docker's `.Id` is always the archive's configuration digest or a registry manifest digest: with Docker's legacy graphdriver store, `.Id` is the image configuration digest (corresponding to `manifest.json`'s `.[0].Config` path), whereas with Docker's containerd image store (the default on fresh Docker Engine 29.x installs, including the Docker 29.10.0 run cited above), `.Id` is the top-level OCI image index/manifest digest (and can match `.RepoDigests`) while `manifest.json`'s `.[0].Config` names a different configuration blob path (`blobs/sha256/<hex>`). With Finch, run `finch images --no-trunc atlas-supply-chain-exercise:local` and record the displayed `IMAGE ID` exactly; Finch documents this as an OCI digest. Do not call a value a registry manifest digest unless the runtime output identifies it as one.

Export the image archive. Docker:

~~~console
$ docker image save --output "$work_dir/atlas-supply-chain-exercise.tar" atlas-supply-chain-exercise:local
~~~

Finch:

~~~console
$ finch save --output "$work_dir/atlas-supply-chain-exercise.tar" atlas-supply-chain-exercise:local
~~~

Save the archive in your temporary working directory. Syft can detect supported Docker and OCI image archives from the file; if your runtime exports an archive Syft does not recognize, record the versions and stop rather than scanning the source directory and calling it an image SBOM.

For Docker, compare the archive's config field with the runtime output:

~~~console
$ tar -xOf "$work_dir/atlas-supply-chain-exercise.tar" manifest.json | jq -r '.[0].Config'
~~~

## Generate and review an SBOM

Record the tool version, then write an SPDX JSON SBOM from the exported image archive:

~~~console
$ syft version
$ syft "$work_dir/atlas-supply-chain-exercise.tar" -o "spdx-json=$work_dir/atlas-supply-chain-exercise.spdx.json"
$ jq -r '.packages[] | [.name, (.versionInfo // "unknown")] | @tsv' "$work_dir/atlas-supply-chain-exercise.spdx.json"
$ sha256sum "$work_dir/atlas-supply-chain-exercise.spdx.json"
~~~

On macOS, use `shasum -a 256` in place of `sha256sum`. Record the hash without the filename. Save the complete output of `syft version`, `cosign version` and the runtime version for your evidence.

Compare the component list with the sample's base image and application. Note packages you expected but did not see, unexpected packages, and any cataloger or platform limitations. Syft's inventory does not decide whether a component is vulnerable; use a separate scanner and a stated advisory database when that is the question.

## Sign a release statement

Create a release statement that binds the image identifier to the exact SBOM bytes. Set these values from your own observed output; do not copy an example digest:

~~~console
$ image_identifier='sha256:REPLACE_WITH_RUNTIME_REPORTED_IDENTIFIER'
$ identifier_kind='REPLACE_WITH_RUNTIME_AND_FIELD_NAME'
$ sbom_sha256='REPLACE_WITH_SHA256SUM_OUTPUT'
$ syft_version='REPLACE_WITH_VERSION_FROM_SYFT_VERSION'
$ runtime_version='REPLACE_WITH_RECORDED_RUNTIME_VERSION'
$ cd "$work_dir"
$ jq -n \
    --arg image_ref 'atlas-supply-chain-exercise:local' \
    --arg image_identifier "$image_identifier" \
    --arg identifier_kind "$identifier_kind" \
    --arg sbom_sha256 "$sbom_sha256" \
    --arg source_revision "$source_revision" \
    --arg syft_version "$syft_version" \
    --arg runtime_version "$runtime_version" \
    '{schema: "container-atlas.local-release/v1", image: {reference: $image_ref, identifier: $image_identifier, identifier_kind: $identifier_kind}, source_revision: $source_revision, sbom: {format: "SPDX JSON", sha256: $sbom_sha256}, tools: {syft: $syft_version, runtime: $runtime_version}}' \
    > atlas-supply-chain-release.json
~~~

Generate a temporary key pair. Cosign prompts for a private-key passphrase; use a unique exercise passphrase and do not put it in shell history or an environment file:

~~~console
$ cosign version
$ cosign generate-key-pair
$ cosign signing-config create --no-default-fulcio --no-default-oidc --no-default-rekor --no-default-tsa --out "$work_dir/local-signing-config.json"
$ cosign sign-blob --yes --key cosign.key --signing-config "$work_dir/local-signing-config.json" --bundle atlas-supply-chain-release.sigstore.json "$work_dir/atlas-supply-chain-release.json"
$ cosign verify-blob --key cosign.pub --bundle atlas-supply-chain-release.sigstore.json --insecure-ignore-tlog "$work_dir/atlas-supply-chain-release.json"
~~~

The signing configuration has no Fulcio, Rekor, OIDC or timestamp service. `--insecure-ignore-tlog` is required because this local bundle has no transparency-log entry; it verifies the signature against your public key but provides no transparency or timestamp evidence. A valid signature says that the statement bytes match the supplied public key. Because you generated that key, it does not identify a trusted publisher. The statement records a source revision but does not prove that the image was built from that source; provenance requires a trustworthy build attestation and an identity policy that verifies it.

## Test tampering and clean up

Change a signed field in a copy. Verification should fail for the changed bytes:

~~~console
$ jq '.image.reference = "atlas-supply-chain-exercise:changed"' "$work_dir/atlas-supply-chain-release.json" > "$work_dir/atlas-supply-chain-release.tampered.json"
$ cosign verify-blob --key cosign.pub --bundle atlas-supply-chain-release.sigstore.json --insecure-ignore-tlog "$work_dir/atlas-supply-chain-release.tampered.json"
~~~

Record the non-zero verification result for the tampered file. Then remove the sample image with the runtime you used:

~~~console
$ docker image rm atlas-supply-chain-exercise:local
~~~

For Finch, use `finch image rm atlas-supply-chain-exercise:local`. Remove `"$work_dir/cosign.key"`, `"$work_dir/atlas-supply-chain-exercise.tar"` and `"$work_dir/atlas-supply-chain-release.tampered.json"` after verification. Keep only the release statement, SBOM, public key, signature bundle, tool versions and command output if you want a local review record. Do not commit the private key, passphrase, or generated artifacts.

## What the exercise proves

If the steps succeed, you have observed that Syft generated an inventory from a local image archive, that a release statement containing a runtime-reported image identifier and SBOM hash verifies under one public key, and that modifying the signed statement breaks that verification. You have **not** proved that the signer is trusted by your organization, that the source revision produced the image, that no vulnerabilities are present, or that ECS/EKS prevents an unsigned image from running.

For a production workflow, identify the build identity you trust, verify provenance against that identity and source policy, scan against a current advisory database, sign the registry image digest or its attestation with an approved key/identity, and enforce verification at every deployment path. See the [supply-chain integrity guide](/security/supply-chain-integrity/) and the [ECR managed signing practice](/practices/aws-ecr-managed-signing/) before adapting the exercise to a real account.
