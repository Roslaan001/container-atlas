#!/usr/bin/env bash
set -euo pipefail

CONTEXT="kind-atlas-image-admission"
POLICY="labs/container-image-admission/admission-policy.yaml"
SIGNED_IMAGE="ghcr.io/kyverno/test-images/cosign:v2-traditional"
UNSIGNED_IMAGE="ghcr.io/kyverno/test-images/cosign:unsigned"

if [[ ! -f "$POLICY" ]]; then
	printf 'Complete %s from the template before running this verifier.\n' "$POLICY" >&2
	exit 1
fi

current_context="$(kubectl config current-context)"
if [[ "$current_context" != "$CONTEXT" ]]; then
	printf 'Current kubectl context is %s; expected the isolated lab context %s.\n' "$current_context" "$CONTEXT" >&2
	exit 1
fi

kubectl --context "$CONTEXT" get deployment kyverno-admission-controller -n kyverno >/dev/null
if ! kubectl --context "$CONTEXT" wait --for=condition=Available deployment/kyverno-admission-controller -n kyverno --timeout=30s >/dev/null; then
	printf 'Kyverno admission controller is not ready.\n' >&2
	exit 1
fi

failure_policy="$(kubectl --context "$CONTEXT" get imagevalidatingpolicy atlas-trusted-images -o jsonpath='{.spec.failurePolicy}')"
if [[ "$failure_policy" != "Fail" ]]; then
	printf 'Expected atlas-trusted-images.spec.failurePolicy=Fail, got %s\n' "$failure_policy" >&2
	exit 1
fi

printf 'Signed fixture admission result:\n'
kubectl --context "$CONTEXT" run atlas-signed-dry-run \
	--image="$SIGNED_IMAGE" --restart=Never --dry-run=server -o name

printf '\nUnsigned fixture rejection result:\n'
set +e
denial="$(kubectl --context "$CONTEXT" run atlas-unsigned-dry-run \
	--image="$UNSIGNED_IMAGE" --restart=Never --dry-run=server -o name 2>&1)"
denial_status=$?
set -e

if [[ $denial_status -eq 0 ]]; then
	printf 'ERROR: unsigned fixture was admitted.\n' >&2
	exit 1
fi
printf '%s\n' "$denial"
if ! grep -Eiq 'image must be signed by the trusted training key|signature|image validation' <<<"$denial"; then
	printf 'The request failed, but the expected signature-policy denial was not present.\n' >&2
	exit 1
fi

printf '\nPolicy failure behavior:\n'
kubectl --context "$CONTEXT" get imagevalidatingpolicy atlas-trusted-images \
	-o jsonpath='validationActions={.spec.validationActions} failurePolicy={.spec.failurePolicy}{"\n"}'
printf 'Both requests used server-side dry-run; no Pods were persisted.\n'
