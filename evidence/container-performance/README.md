# Bounded container performance practice: local validation

Run on 2026-12-16 with Podman 6.2.1, crun, Linux/amd64 and Node.js v24.21.0. The `node:22-alpine` image was pulled from Docker Hub. The comparison used the same image and workload (`--duration=10 --concurrency=4 --iterations=20000`), with the service published only on `127.0.0.1:8080`.

| Configuration | Requests | Throughput | p50 | p95 | p99 | Errors |
|---|---:|---:|---:|---:|---:|---:|
| No explicit CPU quota | 201 | 19.85 requests/s | 221.41 ms | 307.12 ms | 346.05 ms | 0 |
| `--cpus=0.5`, run 1 | 70 | 6.73 requests/s | 539.14 ms | 1186.77 ms | 1763.90 ms | 0 |
| `--cpus=0.5`, repeat | 148 | 14.45 requests/s | 313.66 ms | 418.79 ms | 466.16 ms | 0 |

After the repeated limited run, the container reported `cpu.max` as `50000 100000`; `cpu.stat` reported `nr_throttled=104` and `throttled_usec=1620079`. The workload and quota path worked with this Podman installation. The difference between the two limited runs shows that host load materially affected the short measurement. These results demonstrate the signals the practice asks learners to inspect; they do not establish production capacity. The initial Finch attempt hit a socket permission error and stalled base-image pull; a later Finch validation is listed separately in the practice's `tested_with` metadata.

The test image and both named containers were removed after validation. No AWS resources were created.

## Finch validation (2026-12-16)

The bounded exercise was also run with Finch on Fedora Linux 45 x86_64 using Finch
`a7d1a28055983643f2c9f3362d02f3868274fe11`, nerdctl 2.0.3, BuildKit 0.34.2,
containerd 2.4.3, runc 1.5.3 and Node.js v24.21.0. The image used
`docker.io/library/node:22-alpine`. Both runs used a five-second load window,
concurrency 2 and 5,000 SHA-256 iterations per request, with the endpoint bound
to `127.0.0.1:18080`.

| Configuration | Requests | Throughput | p50 | p95 | p99 | Errors |
|---|---:|---:|---:|---:|---:|---:|
| No explicit CPU quota | 266 | 53.2 requests/s | 33.32 ms | 61.64 ms | 86.12 ms | 0 |
| `--cpus=0.5` | 171 | 34.2 requests/s | 74.50 ms | 90.59 ms | 99.26 ms | 0 |

The baseline cgroup reported `cpu.max` as `max 100000` and no throttled periods.
The limited container reported `cpu.max` as `50000 100000`; `cpu.stat` showed 4
throttled periods out of 11 and 297,313 microseconds throttled. The successful
curl checks immediately after startup initially raced the server and returned
connection refused; the load runs completed with zero request errors after the
server became ready. These short, single runs support the exercise's comparison
but do not isolate quota effects from warm-up or host/runtime scheduling and are
not production capacity evidence.

The uniquely named containers and image were removed after the run. No AWS
resources were created. These results were supplied from the learner's Finch
run and have not been independently reproduced by a reviewer.
