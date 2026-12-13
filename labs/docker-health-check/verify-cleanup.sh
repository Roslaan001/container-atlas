#!/bin/sh
set -eu

LAB_CONTAINER=${LAB_CONTAINER:-atlas-health-check-lab}
LAB_IMAGE_BROKEN=${LAB_IMAGE_BROKEN:-atlas-health-check:broken}
LAB_IMAGE_FIXED=${LAB_IMAGE_FIXED:-atlas-health-check:fixed}

if docker container inspect "$LAB_CONTAINER" >/dev/null 2>&1; then
	echo "Container still exists: $LAB_CONTAINER" >&2
	exit 1
fi

for image in "$LAB_IMAGE_BROKEN" "$LAB_IMAGE_FIXED"; do
	if docker image inspect "$image" >/dev/null 2>&1; then
		echo "Lab image still exists: $image" >&2
		exit 1
	fi
done

echo "Container Atlas local lab resources are removed."
