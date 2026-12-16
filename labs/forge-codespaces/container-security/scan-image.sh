#!/bin/sh
set -eu

engine=${CONTAINER_ENGINE:-docker}
image=${1:-atlas-container-security:local}
script_dir=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
cache_dir="$script_dir/.trivy-cache"
work_dir=$(mktemp -d "${TMPDIR:-/tmp}/container-atlas-scan.XXXXXX")
archive="$work_dir/image.tar"

mkdir -p "$cache_dir"
trap 'rm -rf "$work_dir"' EXIT

case "$engine" in
	docker)
		docker image save --output "$archive" "$image"
		docker run --rm \
			-v "$archive:/image.tar:ro" \
			-v "$cache_dir:/root/.cache/trivy" \
			aquasec/trivy:0.77.0 image --input /image.tar \
			--scanners vuln --severity HIGH,CRITICAL --no-progress
		;;
	finch)
		finch save --output "$archive" "$image"
		finch run --rm \
			-v "$archive:/image.tar:ro" \
			-v "$cache_dir:/root/.cache/trivy" \
			aquasec/trivy:0.77.0 image --input /image.tar \
			--scanners vuln --severity HIGH,CRITICAL --no-progress
		;;
	*)
		printf 'Unsupported CONTAINER_ENGINE: %s (use docker or finch)\n' "$engine" >&2
		exit 2
		;;
esac
