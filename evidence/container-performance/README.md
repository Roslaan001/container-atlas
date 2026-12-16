# Bounded container performance practice: local validation

Run on 2026-12-16 with Podman 6.2.1, crun, Linux/amd64 and Node.js v24.21.0. The `node:22-alpine` image was pulled from Docker Hub. The comparison used the same image and workload (`--duration=10 --concurrency=4 --iterations=20000`), with the service published only on `127.0.0.1:8080`.

| Configuration | Requests | Throughput | p50 | p95 | p99 | Errors |
|---|---:|---:|---:|---:|---:|---:|
| No explicit CPU quota | 201 | 19.85 requests/s | 221.41 ms | 307.12 ms | 346.05 ms | 0 |
| `--cpus=0.5`, run 1 | 70 | 6.73 requests/s | 539.14 ms | 1186.77 ms | 1763.90 ms | 0 |
| `--cpus=0.5`, repeat | 148 | 14.45 requests/s | 313.66 ms | 418.79 ms | 466.16 ms | 0 |

After the repeated limited run, the container reported `cpu.max` as `50000 100000`; `cpu.stat` reported `nr_throttled=104` and `throttled_usec=1620079`. The workload and quota path worked with this Podman installation. The difference between the two limited runs shows that host load materially affected the short measurement. These results demonstrate the signals the practice asks learners to inspect; they do not establish production capacity. Finch was not validated in this environment: the initial Finch build attempt received `permission denied` for `/var/lib/finch/buildkit/buildkitd.sock`, and its base-image pull remained at zero bytes.

The test image and both named containers were removed after validation. No AWS resources were created.
