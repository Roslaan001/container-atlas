# Evidence: the foundations checks with Finch

The foundations lessons ([what a container is](../../content/docs/foundations/what-is-a-container.md),
[exit codes](../../content/docs/foundations/exit-codes-lifecycle.md)) were run with rootless Podman. `finch-tests.sh`
runs the same checks with Finch (containerd and nerdctl) so the pages can say what's the same and what differs.

Finch on Linux runs as root, so the script asks for your sudo password once. It needs no AWS account and removes
every container it starts. Output goes to `finch-<date>.log`.

Results (`finch-2026-11-21.log`, Finch on Fedora with nerdctl 2.0.3): namespaces and cgroup limits matched the
Podman runs; the container's process belonged to root on the host; and all three runtime failures (bad option, not
executable, command not found) exited with status 1, not 125/126/127 as with Docker and Podman.

## Builds with BuildKit (2026-11-22)

BuildKit v0.34.2 (`buildkitd` and `buildctl`, release digest checked) was installed and run as a temporary systemd
unit on Finch's socket, `/var/lib/finch/buildkit/buildkitd.sock`, with the containerd worker in the `default`
namespace. `lambda-provenance.sh` builds the Lambda lab's v1 image with Finch and pushes it to ECR twice:

- Without an attestation: an OCI image manifest. `CreateFunction` accepted it and the function returned the lab's
  normal output (`lambda-provenance-2026-11-22.log`).
- With `--provenance=mode=min`: an OCI image **index** with one entry. `CreateFunction` refused it with
  `InvalidParameterValueException: The image manifest, config or layer media type for the source image … is not
  supported` (`lambda-provenance-2-2026-11-22.log`, which reruns only this case to record the full message).
