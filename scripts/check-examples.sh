#!/usr/bin/env bash
# Static validation for maintained engineering artifacts. This proves syntax or schema
# conformance only; it never changes the content trust status or substitutes for a run.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

CONTAINER_ENGINE="${CONTAINER_ENGINE:-docker}"
require_container_engine() {
	if ! command -v "$CONTAINER_ENGINE" >/dev/null 2>&1; then
		echo "Set CONTAINER_ENGINE to Docker or Finch, or install the pinned linters natively." >&2
		exit 2
	fi
}

run_in_image() {
	require_container_engine
	local image="$1"
	shift
	"$CONTAINER_ENGINE" run --rm -v "$ROOT:/workspace:ro" -w /workspace "$image" "$@"
}

mapfile -d '' shell_files < <(find scripts labs evidence sandbox -type f -name '*.sh' -print0)
if ((${#shell_files[@]})); then
	for file in "${shell_files[@]}"; do bash -n "$file"; done
	changed_shell_files=()
	if [[ -n "${GITHUB_BASE_REF:-}" ]]; then
		base_ref="origin/${GITHUB_BASE_REF}"
		git rev-parse --verify "$base_ref" >/dev/null
		while IFS= read -r file; do
			[[ -f "$file" ]] && changed_shell_files+=("$file")
		done < <(git diff --name-only --diff-filter=ACMR "${base_ref}...HEAD" -- '*.sh')
	else
		while IFS= read -r file; do
			[[ -f "$file" ]] && changed_shell_files+=("$file")
		done < <({ git diff --name-only --diff-filter=ACMR HEAD -- '*.sh'; git ls-files --others --exclude-standard -- '*.sh'; } | sort -u)
	fi
	if command -v shellcheck >/dev/null 2>&1; then
		shellcheck --severity=error "${shell_files[@]}"
		if ((${#changed_shell_files[@]})); then shellcheck --severity=warning "${changed_shell_files[@]}"; fi
	else
		run_in_image koalaman/shellcheck:v0.11.0 --severity=error "${shell_files[@]}"
		if ((${#changed_shell_files[@]})); then
			run_in_image koalaman/shellcheck:v0.11.0 --severity=warning "${changed_shell_files[@]}"
		fi
	fi
fi

mapfile -t dockerfiles < <(rg --files labs evidence -g Dockerfile -g 'Dockerfile.*' | sort)
if ((${#dockerfiles[@]})); then
	if command -v hadolint >/dev/null 2>&1; then
		hadolint --failure-threshold warning "${dockerfiles[@]}"
	else
		run_in_image hadolint/hadolint:v2.16.1-alpine hadolint --failure-threshold warning "${dockerfiles[@]}"
	fi
fi

mapfile -t compose_files < <(rg --files labs -g compose.yaml -g compose.yml | sort)
if ((${#compose_files[@]})); then
	require_container_engine
	"$CONTAINER_ENGINE" compose version >/dev/null
	for file in "${compose_files[@]}"; do "$CONTAINER_ENGINE" compose -f "$file" config --quiet; done
fi

mapfile -t manifests < <(rg -l '^apiVersion:' labs evidence -g '*.yaml' -g '*.yml' | sort)
if ((${#manifests[@]})); then
	node scripts/check-kubernetes-schemas.mjs
	custom_schema_location="file://${ROOT}/schemas/kubernetes/{{.Group}}/{{.ResourceKind}}_{{.ResourceAPIVersion}}.json"
	container_custom_schema_location='file:///workspace/schemas/kubernetes/{{.Group}}/{{.ResourceKind}}_{{.ResourceAPIVersion}}.json'
	if command -v kubeconform >/dev/null 2>&1; then
		kubeconform -strict -summary -ignore-missing-schemas -kubernetes-version 1.37.0 -schema-location "$custom_schema_location" -schema-location default "${manifests[@]}"
	else
		run_in_image ghcr.io/yannh/kubeconform:v0.8.0-alpine -strict -summary -ignore-missing-schemas -kubernetes-version 1.37.0 -schema-location "$container_custom_schema_location" -schema-location default "${manifests[@]}"
	fi
fi

mapfile -t workflows < <(rg --files .github/workflows -g '*.yml' -g '*.yaml' | sort)
if ((${#workflows[@]})); then
	if command -v actionlint >/dev/null 2>&1; then
		actionlint "${workflows[@]}"
	else
		run_in_image rhysd/actionlint:1.7.12 "${workflows[@]}"
	fi
fi

echo "Static example validation passed. No execution or service verification was performed."
