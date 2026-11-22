# Evidence: the Lambda lab with Docker

The lab in [`content/docs/lambda/container-first-function.mdx`](../../content/docs/lambda/container-first-function.mdx) is written and measured with Podman. `run-docker.sh` runs its image steps with Docker instead (issue #12), using the lab's own stack, function name, app and cleanup scripts.

| File | What it is |
|---|---|
| `run-docker.sh` | The run: plain `docker build`, then the page's `docker build --provenance=false`, an immutable-tag push, and v2. Cleans up on exit. Cost: well under US$0.01. |
| `run-2026-11-22.log` | Output from eu-west-2, 2026-11-22. Account ID replaced with 111122223333. |

Results (Docker 29.10.0, rootless, containerd image store; Buildx 0.39.1; AWS CLI 2.41.2):

- `docker build --platform linux/amd64` (Buildx defaults) pushed an OCI image index: one `linux/amd64` manifest and an attestation manifest with platform `unknown/unknown`. `create-function` refused it with `InvalidParameterValueException: The image manifest, config or layer media type for the source image … is not supported.`
- `docker build --platform linux/amd64 --provenance=false` pushed a single OCI image manifest. The function went Active, and the v1 and v2 (pandas) images both ran.
- Pushing a different image to an existing tag failed with `error from registry: The image tag 'v1' already exists in the 'atlas-lab/orders-fn' repository and cannot be overwritten because the tag is immutable.` Pushing the identical image again succeeded.
- Cleanup: the function's log group reappeared after cleanup deleted it, because the last invocation's logs arrived afterwards. Running `cleanup.sh` again removed it, and `verify-cleanup.sh` then reported everything gone (in the log).

The pushes took most of the hour because of a slow upload link; that has no bearing on the results.
