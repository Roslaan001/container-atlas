#!/bin/sh
set -eu

LAB_CONTAINER=${LAB_CONTAINER:-atlas-health-check-lab}
LAB_IMAGE_BROKEN=${LAB_IMAGE_BROKEN:-atlas-health-check:broken}
LAB_IMAGE_FIXED=${LAB_IMAGE_FIXED:-atlas-health-check:fixed}
CONTAINER_CLI=${CONTAINER_CLI:-docker}
LABEL_KEY=org.container-atlas.lab
LABEL_VALUE=docker-health-check

case "$CONTAINER_CLI" in
	docker)
		inspect_container() { docker container inspect "$@"; }
		inspect_image() { docker image inspect "$@"; }
		remove_container() { docker container rm -f "$@"; }
		remove_image() { docker image rm "$@"; }
		;;
	finch)
		inspect_container() { finch inspect --type container "$@"; }
		inspect_image() { finch inspect --type image "$@"; }
		remove_container() { finch rm -f "$@"; }
		remove_image() { finch rmi "$@"; }
		;;
	*)
		echo "CONTAINER_CLI must be either docker or finch." >&2
		exit 2
		;;
esac

if inspect_container "$LAB_CONTAINER" >/dev/null 2>&1; then
	label=$(inspect_container --format "{{ index .Config.Labels \"$LABEL_KEY\" }}" "$LAB_CONTAINER")
	if [ "$label" != "$LABEL_VALUE" ]; then
		echo "Refusing to remove $LAB_CONTAINER: it is not labelled for this lab." >&2
		exit 1
	fi
	remove_container "$LAB_CONTAINER"
fi

for image in "$LAB_IMAGE_BROKEN" "$LAB_IMAGE_FIXED"; do
	if inspect_image "$image" >/dev/null 2>&1; then
		label=$(inspect_image --format "{{ index .Config.Labels \"$LABEL_KEY\" }}" "$image")
		if [ "$label" != "$LABEL_VALUE" ]; then
			echo "Refusing to remove $image: it is not labelled for this lab." >&2
			exit 1
		fi
		remove_image "$image"
	fi
done
