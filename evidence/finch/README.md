# Evidence: the foundations checks with Finch

The foundations lessons ([what a container is](../../content/docs/foundations/what-is-a-container.md),
[exit codes](../../content/docs/foundations/exit-codes-lifecycle.md)) were run with rootless Podman. `finch-tests.sh`
runs the same checks with Finch (containerd and nerdctl) so the pages can say what's the same and what differs.

Finch on Linux runs as root, so the script asks for your sudo password once. It needs no AWS account and removes
every container it starts. Output goes to `finch-<date>.log`.

Not covered: building images. Finch's build path needs BuildKit (`buildkitd`), which isn't installed on the test
machine, so the Dockerfile and Lambda image builds remain Podman-only.
