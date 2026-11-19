#!/usr/bin/env bash
# Reproduces the local evidence for the "exec format error" incident. Needs Podman. Costs nothing.
# Run it on an x86_64 machine WITHOUT qemu/binfmt emulation for arm64, or the arm64 image will
# silently run under emulation and nothing will fail. That is part of the lesson.
set -euo pipefail
cd "$(dirname "$0")"
if ls /proc/sys/fs/binfmt_misc 2>/dev/null | grep -qiE 'aarch64|arm64'; then
  echo "warning: arm64 emulation is registered on this host; the arm64 image may run instead of failing" >&2
fi
for arch in amd64 arm64; do
  podman build -q --platform "linux/${arch}" -t "localhost/orders-api:${arch}" app/orders-api >/dev/null
  podman image inspect "localhost/orders-api:${arch}" --format "orders-api:${arch} is {{.Os}}/{{.Architecture}}"
done
echo "host is $(uname -m)"
for arch in amd64 arm64; do
  echo "== run orders-api:${arch}"
  podman run --rm "localhost/orders-api:${arch}" || echo "exit code $?"
done
