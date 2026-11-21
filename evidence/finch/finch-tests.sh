#!/usr/bin/env bash
# The foundations lessons were run with rootless Podman. This runs the same checks with Finch (containerd with
# nerdctl), the other runtime the site mentions, so the pages can say what's the same and what differs.
#
#   ./finch-tests.sh            # asks for your sudo password once: Finch on Linux runs as root
#
# Checks, each from a lesson:
#   - what-is-a-container: PID namespace, the container's process seen from the host, namespace IDs, cgroup limits
#   - exit-codes-lifecycle: the runtime's own exit statuses, 125 (bad option), 126 (not executable) and 127 (not found)
# Local only, no AWS, nothing left behind (containers are removed). Output: finch-2026-11-21.log (or today's date).
set -uo pipefail
cd "$(dirname "$0")"
LOG=finch-$(date -u +%F).log
S="sudo ${SUDO_OPTS:-}"   # SUDO_OPTS=-A uses $SUDO_ASKPASS instead of prompting
F="$S finch"
IMG=public.ecr.aws/docker/library/python:3.13-alpine
exec > >(tee "$LOG") 2>&1
$S -v || { echo "needs sudo"; exit 1; }
$S systemctl start containerd
echo "== $(date -u +%FT%TZ) $($F version 2>/dev/null | grep -m1 -E '^ Version' | xargs), nerdctl $($F version 2>/dev/null | grep -A1 nerdctl | grep -m1 Version | awk '{print $2}'), $(uname -sr)"
$F pull -q $IMG >/dev/null

echo; echo "== 1. PID namespace"
$F run --rm $IMG sh -c 'echo "PID of my shell: $$"; ps'

echo; echo "== 2. The host sees an ordinary process"
$F run -d --name ns-demo $IMG sleep 60 >/dev/null
sleep 2
ps -o pid,user,cmd -C sleep | grep -E 'PID|sleep 60'
$F rm -f ns-demo >/dev/null

echo; echo "== 3. Namespace IDs, container then host"
$F run --rm $IMG sh -c 'for n in pid net mnt uts; do readlink /proc/self/ns/$n; done; hostname'
for n in pid net mnt uts; do readlink /proc/self/ns/$n; done; hostname

echo; echo "== 4. Limits are kernel settings"
$F run --rm --memory=64m --cpus=0.5 $IMG sh -c 'echo "memory.max: $(cat /sys/fs/cgroup/memory.max)"; echo "cpu.max: $(cat /sys/fs/cgroup/cpu.max)"'

echo; echo "== 5. The runtime's own exit statuses"
$F run --rm --no-such-option $IMG true; echo "exit status: $?  (bad option; Docker and Podman use 125)"
$F run --rm $IMG /etc/hostname; echo "exit status: $?  (not executable; Docker and Podman use 126)"
$F run --rm $IMG pyhton /app/app.py; echo "exit status: $?  (command not found; Docker and Podman use 127)"
$F run --rm $IMG sh -c 'exit 3'; echo "exit status: $?  (the application's own exit code)"

echo; echo "== done; containers removed"
$F ps -a --filter name=ns-demo --format '{{.Names}}'
