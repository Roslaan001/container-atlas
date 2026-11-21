# Evidence: the foundations checks with Finch

The foundations lessons ([what a container is](../../content/docs/foundations/what-is-a-container.md),
[exit codes](../../content/docs/foundations/exit-codes-lifecycle.md)) were run with rootless Podman. `finch-tests.sh`
runs the same checks with Finch (containerd and nerdctl) so the pages can say what's the same and what differs.

Finch on Linux runs as root, so the script asks for your sudo password once. It needs no AWS account and removes
every container it starts. Output goes to `finch-<date>.log`.

Results (`finch-2026-11-21.log`, Finch on Fedora with nerdctl 2.0.3): namespaces and cgroup limits matched the
Podman runs; the container's process belonged to root on the host; and all three runtime failures (bad option, not
executable, command not found) exited with status 1, not 125/126/127 as with Docker and Podman.

Not covered: building images. Finch's build path needs BuildKit (`buildkitd`), which isn't installed on the test
machine, so the Dockerfile and Lambda image builds remain Podman-only.
