---
title: Sign and verify an ECR image with AWS Signer
description: Use ECR managed signing for one disposable private repository, verify the exact image digest's signing status, and remove the account-level rule safely.
atlas:
  type: practice
  services: [ECR, AWS Signer]
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: intermediate
  environment: aws
  aws_region: eu-west-2
  tested_with:
    - Amazon ECR managed signing and AWS Signer, Notation-OCI-SHA384-ECDSA
    - Podman 6.2.1 and AWS CLI 2.43.5
  competencies:
    - security.supply-chain.verify
    - security.images.pin
  references:
    - title: Managed signing in Amazon ECR
      url: https://docs.aws.amazon.com/AmazonECR/latest/userguide/managed-signing.html
    - title: AWS Signer image signing steps
      url: https://docs.aws.amazon.com/signer/latest/developerguide/image-signing-steps.html
    - title: AWS Signer signing profile prerequisites and permissions
      url: https://docs.aws.amazon.com/signer/latest/developerguide/image-signing-prerequisites.html
    - title: Signature verification in Amazon ECR
      url: https://docs.aws.amazon.com/AmazonECR/latest/userguide/image-signing-verification.html
    - title: Amazon ECR pricing
      url: https://aws.amazon.com/ecr/pricing/
  known_limitations:
    - Validated once in AWS eu-west-2 on 2026-12-20 with Podman 6.2.1; the image digest completed managed signing and the temporary resources were removed (no raw run log is committed under evidence/ or labs/). AWS Signer and ECR managed-signing guidance was rechecked against documentation on 2026-12-26. The practice intentionally refuses to change a registry that already has any managed-signing rules.
    - Managed-signing configuration is registry-wide for the account and Region. The exercise adds a rule filtered to one unique repository, then deletes the signing configuration; use only an account and Region with no existing signing configuration.
    - A successful ECR signing status confirms the service generated a signature for the image digest. It does not establish source provenance, trusted publisher identity, vulnerability status, or deployment enforcement.
    - AWS Signer has no additional charge for ECR image signing; ECR image and signature storage remain billable until deleted.
  assessment:
    mode: practical
    objective: Bind a managed AWS Signer result to the exact ECR image digest and explain the scope and limits of that evidence.
    task: |
      In a dedicated sandbox account and Region with no pre-existing ECR managed-signing configuration, create a unique private repository and a Notation signing profile. Configure a repository-filtered managed-signing rule, push one small disposable image with Finch or Podman, and poll ECR signing status for the exact image digest. Record the repository, digest, profile ARN, signing status and timestamps, then remove the signing configuration and image/repository, cancel the profile, and verify cleanup.
    acceptance_criteria:
      - Record AWS account and Region, AWS CLI, container engine, image reference and exact ECR digest; redact account identifiers from any public evidence.
      - Show that the account and Region had no existing signing rules before the exercise and that the new rule filters only the unique exercise repository.
      - Show `COMPLETE` signing status for the exact digest, not only the image tag or existence of a signing profile. ECR uses `COMPLETE` to mean the signature was successfully generated.
      - Explain that managed signing does not itself verify trusted source provenance, scan for vulnerabilities, or block unsigned workloads at deployment.
      - Delete only exercise resources, verify the repository is gone, the signing profile is cancelled, and no managed-signing configuration remains.
      - Do not claim AWS EKS admission enforcement; this exercise verifies an ECR signature result only.
    evidence: command-output
    evaluation: self-assessed
---

This exercise uses **ECR managed signing**. ECR asks AWS Signer to sign newly
pushed images that match a registry signing rule. It avoids an EKS cluster and
does not install a local Notation trust policy. The ECR managed-signing rule is
registry configuration scoped to one AWS account and Region, so this practice
is only for a dedicated sandbox account/Region where no rules already exist.

**Stop before changing anything if** the current account/Region has a signing
configuration, the profile or repository names below already exist, or you
cannot identify and restore the exact exercise resources. Do not use a shared
or production registry. The exercise creates no EC2, EKS, load balancer, or
network resources. AWS Signer adds no charge for ECR image signing; ECR charges
for stored image and signature bytes until cleanup. Check the current [ECR
pricing](https://aws.amazon.com/ecr/pricing/) for the selected Region.

## Confirm prerequisites and pre-existing configuration

Use an account and Region approved for the exercise, with AWS CLI, Finch or
Podman, and `jq` installed locally (`jq` is used by the cleanup guard). The AWS
identity needs ECR repository and image operations,
`ecr:PutSigningConfiguration`, `ecr:GetSigningConfiguration`,
`ecr:DeleteSigningConfiguration`, `ecr:DescribeImageSigningStatus`, AWS Signer
profile creation, inspection (`signer:GetSigningProfile`), and cancellation,
and `signer:SignPayload` on the newly created profile.
`ecr:GetAuthorizationToken` requires `Resource: "*"`; scope repository actions
to the unique repository. Do not add a broad permanent IAM policy for this
practice.

```bash
export AWS_PROFILE=sandbox
export AWS_REGION=eu-west-2
export REPOSITORY=atlas-signer-lab-REPLACE_WITH_UNIQUE_SUFFIX
export PROFILE=atlas_signer_lab_REPLACE_WITH_UNIQUE_SUFFIX
[[ "$PROFILE" =~ ^[A-Za-z0-9_]{2,64}$ ]] || { echo 'Invalid AWS Signer profile name' >&2; exit 1; }
aws sts get-caller-identity
aws ecr get-signing-configuration --region "$AWS_REGION"
```

AWS Signer profile names are 2–64 characters and accept only letters, digits,
and underscores. Keep the `atlas_signer_lab_` prefix plus suffix within that
limit; do not use hyphens in the profile suffix.

Record the account ID and inspect the full response. On a clean registry with
no managed-signing rules, `aws ecr get-signing-configuration` returns
`SigningConfigurationNotFoundException`; that error is the expected starting
state. If the command instead returns any signing rules, **stop**. This lab does not save or replace existing registry
configuration. Use an account/Region with no rules. Choose a fresh suffix for
the repository and signing profile; do not reuse names from an earlier run.

## Create a profile and repository

Create a signing profile for Notation OCI image signatures, then a private ECR
repository:

```bash
aws signer put-signing-profile --profile-name "$PROFILE" \
  --platform-id Notation-OCI-SHA384-ECDSA --region "$AWS_REGION"
export SIGNING_PROFILE_ARN="$(aws signer get-signing-profile --profile-name "$PROFILE" \
  --region "$AWS_REGION" --query 'arn' --output text
 )"
aws ecr create-repository --repository-name "$REPOSITORY" \
  --image-tag-mutability IMMUTABLE --region "$AWS_REGION"
```

Create a file named
`/tmp/atlas-ecr-signing-config.json` containing this rule, replacing the profile
ARN. The filter is the exact unique repository name, with no wildcard:

```json
{
  "rules": [
    {
      "signingProfileArn": "arn:aws:signer:eu-west-2:ACCOUNT_ID:/signing-profiles/atlas_signer_lab_UNIQUE_SUFFIX",
      "repositoryFilters": [
        {
          "filter": "atlas-signer-lab-UNIQUE_SUFFIX",
          "filterType": "WILDCARD_MATCH"
        }
      ]
    }
  ]
}
```

Confirm once more that no signing configuration has appeared since preflight,
then configure managed signing:

```bash
aws ecr get-signing-configuration --region "$AWS_REGION"
aws ecr put-signing-configuration --region "$AWS_REGION" \
  --signing-configuration file:///tmp/atlas-ecr-signing-config.json
aws ecr get-signing-configuration --region "$AWS_REGION"
```

The signing configuration is registry-wide, but this rule matches only the
unique repository. If the second preflight now shows a configuration created
by another actor, stop and do not overwrite it.

## Push a disposable image and verify its digest

Build and push the small local fixture in `labs/ecr-managed-signing/` with one
container engine. Keep the same engine for build, login, tag and push so its
local image store is used throughout. The image source is deliberately minimal;
this activity tests signing identity, not image security or application
behavior.

```bash
CONTAINER_ENGINE=finch
# If using Podman instead, set this to podman before continuing.
"$CONTAINER_ENGINE" build -t atlas-ecr-signing:local labs/ecr-managed-signing
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
REGISTRY="$ACCOUNT_ID.dkr.ecr.$AWS_REGION.amazonaws.com"
IMAGE="$REGISTRY/$REPOSITORY:exercise-1"
aws ecr get-login-password --region "$AWS_REGION" | \
  "$CONTAINER_ENGINE" login --username AWS --password-stdin "$REGISTRY"
"$CONTAINER_ENGINE" tag atlas-ecr-signing:local "$IMAGE"
"$CONTAINER_ENGINE" push "$IMAGE"
aws ecr describe-images --repository-name "$REPOSITORY" --region "$AWS_REGION" \
  --image-ids imageTag=exercise-1 \
  --query 'imageDetails[0].[imageDigest,imagePushedAt]' --output table
```

Copy the returned digest into `IMAGE_DIGEST`, then poll the ECR signing status
for that digest. Signing is asynchronous; allow several minutes and stop after
ten minutes if it remains pending or fails. Do not infer success from the
presence of the profile or the image tag.

```bash
export IMAGE_DIGEST=sha256:REPLACE_WITH_RETURNED_DIGEST
aws ecr describe-image-signing-status --repository-name "$REPOSITORY" \
  --region "$AWS_REGION" --image-id "imageDigest=$IMAGE_DIGEST"
```

Capture the exact digest and `COMPLETE` status. If it fails, inspect the
signing status/error and the pushing identity's `signer:SignPayload` permission.
Do not broaden permissions to `*` to make a failed test pass.

## Guarded cleanup

The cleanup helper validates the current AWS account against the profile ARN,
then requires the **entire current signing configuration** to equal exactly
one rule with this profile ARN and the exact repository filter. It reads the
configuration again immediately before deletion. If any actor added or changed
a rule, profile ARN, filter, or extra field, the helper exits before changing
the configuration, repository, or profile. ECR does not provide a conditional
delete/ETag for this API, so run cleanup only while the dedicated account/Region
is under your control and no other writer can change the configuration.

Export the same values you used during setup and run the guard:

```bash
export AWS_REGION=eu-west-2
export REPOSITORY=atlas-signer-lab-UNIQUE_SUFFIX
export SIGNING_PROFILE_ARN=arn:aws:signer:eu-west-2:ACCOUNT_ID:/signing-profiles/atlas_signer_lab_UNIQUE_SUFFIX
./labs/ecr-managed-signing/cleanup.sh
```

The helper removes the registry configuration, repository and profile, then
verifies that the signing configuration is absent. It cancels the signing
profile, which remains recorded with status `Canceled`. If the guard refuses,
do not remove the configuration manually; ask the account owner to review the
changed account-level state. Remove the local image and temporary JSON file:

```bash
"$CONTAINER_ENGINE" rmi atlas-ecr-signing:local "$IMAGE"
rm -f /tmp/atlas-ecr-signing-config.json
```

## Observed validation run

On 2026-12-20, the disposable image digest
`sha256:0d750b4e1f5143c11e2ce7f16faf3777a018970eeaab3ae468eb745d68726ac1`
returned `COMPLETE` for the dedicated Notation profile in `eu-west-2`. The
temporary registry configuration was absent after cleanup, the repository was
deleted, and the profile reported `Canceled`. Podman was used because the
machine's Finch BuildKit socket required sudo access.

This exercise proves that ECR reported an AWS Signer signature for one exact
image digest. It does not establish that the image was built from an approved
source, that the profile identity is trusted by your organization, that the
image is free of vulnerabilities, or that an ECS/EKS deployment rejects
unsigned images. For EKS admission enforcement, use the separate local
[Kubernetes admission practice](/practices/container-image-admission/) and
review AWS's [EKS image verification documentation](https://docs.aws.amazon.com/eks/latest/userguide/image-verification.html).
