#!/bin/sh
set -eu

LAB_CONTAINER=${LAB_CONTAINER:-atlas-health-check-lab}
LAB_IMAGE_BROKEN=${LAB_IMAGE_BROKEN:-atlas-health-check:broken}
LAB_IMAGE_FIXED=${LAB_IMAGE_FIXED:-atlas-health-check:fixed}
LABEL_KEY=org.container-atlas.lab
LABEL_VALUE=docker-health-check

if docker container inspect "$LAB_CONTAINER" >/dev/null 2>&1; then
	label=$(docker container inspect --format "{{ index .Config.Labels \"$LABEL_KEY\" }}" "$LAB_CONTAINER")
	if [ "$label" != "$LABEL_VALUE" ]; then
		echo "Refusing to remove $LAB_CONTAINER: it is not labelled for this lab." >&2
		exit 1
	fi
	docker container rm -f "$LAB_CONTAINER"
fi

for image in "$LAB_IMAGE_BROKEN" "$LAB_IMAGE_FIXED"; do
	if docker image inspect "$image" >/dev/null 2>&1; then
		label=$(docker image inspect --format "{{ index .Config.Labels \"$LABEL_KEY\" }}" "$image")
		if [ "$label" != "$LABEL_VALUE" ]; then
			echo "Refusing to remove $image: it is not labelled for this lab." >&2
			exit 1
		fi
		docker image rm "$image"
	fi
done
