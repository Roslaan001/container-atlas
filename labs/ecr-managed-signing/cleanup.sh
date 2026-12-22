#!/usr/bin/env bash
set -Eeuo pipefail

# Remove the registry-wide ECR signing configuration only when it is exactly
# the single rule created for this lab. ECR exposes no conditional delete/ETag,
# so run this only while the dedicated account/Region is under the learner's
# control. A second read immediately before deletion narrows the race window.

die() {
	printf 'Refusing cleanup: %s\n' "$*" >&2
	exit 1
}

need() {
	command -v "$1" >/dev/null 2>&1 || die "required command not found: $1"
}

need aws
need jq

: "${AWS_REGION:?Set AWS_REGION to the Region used for this exercise}"
: "${REPOSITORY:?Set REPOSITORY to the exact unique atlas-signer-lab-* repository}"
: "${SIGNING_PROFILE_ARN:?Set SIGNING_PROFILE_ARN to the exact profile ARN returned during setup}"

[[ "$REPOSITORY" == atlas-signer-lab-* ]] || die "REPOSITORY must begin with atlas-signer-lab-"
PROFILE_NAME="${SIGNING_PROFILE_ARN##*/signing-profiles/}"
[[ "$SIGNING_PROFILE_ARN" == arn:aws:signer:"$AWS_REGION":*:/signing-profiles/atlas_signer_lab_* ]] || \
	die "SIGNING_PROFILE_ARN must be an AWS commercial signer ARN in AWS_REGION with an atlas_signer_lab_ profile name"
[[ "$PROFILE_NAME" =~ ^atlas_signer_lab_[A-Za-z0-9_]{1,47}$ ]] || \
	die "profile name must use only letters, digits, or underscores and be at most 64 characters"

ACCOUNT_ID="${SIGNING_PROFILE_ARN#arn:aws:signer:$AWS_REGION:}"
ACCOUNT_ID="${ACCOUNT_ID%%:*}"
[[ "$ACCOUNT_ID" =~ ^[0-9]{12}$ ]] || die "profile ARN does not contain a 12-digit account ID"

CALLER_ACCOUNT="$(aws sts get-caller-identity --query Account --output text --region "$AWS_REGION")"
[[ "$CALLER_ACCOUNT" == "$ACCOUNT_ID" ]] || die "AWS caller account $CALLER_ACCOUNT does not match profile account $ACCOUNT_ID"

EXPECTED="$(jq -cn --arg arn "$SIGNING_PROFILE_ARN" --arg repo "$REPOSITORY" \
	'{rules:[{signingProfileArn:$arn,repositoryFilters:[{filter:$repo,filterType:"WILDCARD_MATCH"}]}]}')"

read_current_config() {
	aws ecr get-signing-configuration --region "$AWS_REGION" --output json
}

matches_expected_config() {
	jq -e --argjson expected "$EXPECTED" '.signingConfiguration == $expected' >/dev/null
}

CONFIG_ERROR="$(mktemp)"
trap 'rm -f "$CONFIG_ERROR"' EXIT

# Accept an already-absent configuration so a retry can finish cleanup after
# an earlier run deleted the rule but failed while deleting the repository or
# canceling the profile. Any remaining configuration must still be exactly the
# lab's one-rule configuration before it can be removed.
CONFIG_PRESENT=0
if CURRENT="$(read_current_config 2>"$CONFIG_ERROR")"; then
	if printf '%s\n' "$CURRENT" | matches_expected_config; then
		CONFIG_PRESENT=1
	elif ! jq -e '(.signingConfiguration.rules // []) | length == 0' <<<"$CURRENT" >/dev/null; then
		die "current signing configuration differs from this lab's one-rule configuration; no changes made"
	fi
elif ! grep -q 'SigningConfigurationNotFoundException' "$CONFIG_ERROR"; then
	die "could not read current ECR signing configuration; no changes made"
fi

if [[ "$CONFIG_PRESENT" == 1 ]]; then
	# Re-read immediately before deletion. ECR has no conditional delete/ETag, so
	# no other writer may change this account/Region during cleanup.
	CURRENT="$(read_current_config)" || die "could not re-read current ECR signing configuration"
	printf '%s\n' "$CURRENT" | matches_expected_config || \
		die "signing configuration changed during cleanup; no changes made"

	printf 'Removing the verified lab-only ECR signing configuration in %s (%s).\n' "$AWS_REGION" "$ACCOUNT_ID"
	aws ecr delete-signing-configuration --region "$AWS_REGION" >/dev/null

	# Verify removal before touching exercise resources. If another actor created
	# a new configuration, preserve the repository and profile.
	if CURRENT="$(read_current_config 2>"$CONFIG_ERROR")"; then
		jq -e '(.signingConfiguration.rules // []) | length == 0' <<<"$CURRENT" >/dev/null || \
			die "a signing configuration still exists after deletion; repository and profile preserved"
	elif ! grep -q 'SigningConfigurationNotFoundException' "$CONFIG_ERROR"; then
		die "could not confirm registry signing configuration removal; repository and profile preserved"
	fi
else
	printf 'Signing configuration is already absent; continuing exercise resource cleanup.\n'
fi

if aws ecr describe-repositories --repository-names "$REPOSITORY" \
	--region "$AWS_REGION" >/dev/null 2>"$CONFIG_ERROR"; then
	aws ecr delete-repository --repository-name "$REPOSITORY" --force --region "$AWS_REGION"
elif grep -q 'RepositoryNotFoundException' "$CONFIG_ERROR"; then
	printf 'Exercise repository is already absent; continuing profile cleanup.\n'
else
	die "could not inspect the exercise repository; signing profile preserved"
fi

PROFILE_STATUS="$(aws signer get-signing-profile --profile-name "$PROFILE_NAME" \
	--region "$AWS_REGION" --query status --output text 2>/dev/null || true)"
if [[ "$PROFILE_STATUS" == Active ]]; then
	aws signer cancel-signing-profile --profile-name "$PROFILE_NAME" --region "$AWS_REGION"
elif [[ "$PROFILE_STATUS" != Canceled && "$PROFILE_STATUS" != None ]]; then
	die "signing profile has unexpected status '$PROFILE_STATUS'; repository was removed, profile preserved"
fi

FINAL_PROFILE_STATUS="$(aws signer get-signing-profile --profile-name "$PROFILE_NAME" \
	--region "$AWS_REGION" --query status --output text)"
[[ "$FINAL_PROFILE_STATUS" == Canceled ]] || die "profile cleanup not verified: final status is '$FINAL_PROFILE_STATUS'"

printf 'Cleanup complete. Repository is deleted, signing configuration is absent, and profile status is Canceled in %s.\n' "$AWS_REGION"
