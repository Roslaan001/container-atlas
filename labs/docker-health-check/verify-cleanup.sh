#!/bin/sh
set -eu

LAB_CONTAINER=${LAB_CONTAINER:-atlas-health-check-lab}
LAB_IMAGE_BROKEN=${LAB_IMAGE_BROKEN:-atlas-health-check:broken}
LAB_IMAGE_FIXED=${LAB_IMAGE_FIXED:-atlas-health-check:fixed}
CONTAINER_CLI=${CONTAINER_CLI:-docker}

case "$CONTAINER_CLI" in
	docker)
		inspect_container() { docker container inspect "$@"; }
		inspect_image() { docker image inspect "$@"; }
		;;
	finch)
		inspect_container() { finch inspect --type container "$@"; }
		inspect_image() { finch inspect --type image "$@"; }
		;;
	*)
		echo "CONTAINER_CLI must be either docker or finch." >&2
		exit 2
		;;
esac

if inspect_container "$LAB_CONTAINER" >/dev/null 2>&1; then
	echo "Container still exists: $LAB_CONTAINER" >&2
	exit 1
fi

for image in "$LAB_IMAGE_BROKEN" "$LAB_IMAGE_FIXED"; do
	if inspect_image "$image" >/dev/null 2>&1; then
		echo "Lab image still exists: $image" >&2
		exit 1
	fi
done

echo "Container Atlas local lab resources are removed."
