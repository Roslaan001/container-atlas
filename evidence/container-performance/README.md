# Bounded container performance practice: local validation

Run on 2026-12-16 with Podman 6.2.1, crun, Linux/amd64 and Node.js v24.21.0. The `node:22-alpine` image was pulled from Docker Hub. The comparison used the same image and workload (`--duration=5 --concurrency=2 --iterations=5000`), with the service published only on `127.0.0.1:8080`.

| Configuration | Requests | Throughput | p50 | p95 | p99 | Errors |
|---|---:|---:|---:|---:|---:|---:|
| No explicit CPU quota | 349 | 69.8 requests/s | 29.38 ms | 39.48 ms | 47.64 ms | 0 |
| `--cpus=0.5` | 141 | 28.2 requests/s | 80.65 ms | 100.52 ms | 102.33 ms | 0 |

The limited container reported `cpu.max` as `50000 100000`; `cpu.stat` showed nonzero throttling during the run. This is evidence that the workload and quota path worked with this Podman installation. The short synthetic run is sensitive to host load and warm-up and does not establish production capacity. Finch was not validated in this environment: the initial Finch build attempt received `permission denied` for `/var/lib/finch/buildkit/buildkitd.sock`, and the base-image pull remained at zero bytes.

The test image and both named containers were removed after validation. No AWS resources were created.
