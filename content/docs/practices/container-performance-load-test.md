---
title: Measure container performance under bounded load
description: Run the same short local workload with and without a CPU quota, compare throughput and tail latency, and support a bottleneck hypothesis with runtime evidence.
sidebar:
  order: 25
atlas:
  type: practice
  status: locally-tested
  last_reviewed: 2026-12-16
  level: intermediate
  environment: local
  competencies:
    - foundations.performance.load-testing
    - foundations.resources.cpu-throttling
  references:
    - title: Finch CLI reference
      url: https://runfinch.com/docs/cli-reference/finch/
    - title: Node.js HTTP API
      url: https://nodejs.org/api/http.html
    - title: Node.js crypto API
      url: https://nodejs.org/api/crypto.html
    - title: Control Group v2 CPU controller
      url: https://docs.kernel.org/admin-guide/cgroup-v2.html
    - title: curl command-line manual
      url: https://curl.se/docs/manpage.html#--retry-all-errors
  tested_with:
    - Podman 6.2.1 with crun on Linux/amd64; Node.js v24.21.0
    - Docker CLI 29.10.0 with Podman 6.2.1 through its Docker-compatible API on Fedora Linux 45 x86_64
    - Finch a7d1a28055983643f2c9f3362d02f3868274fe11, nerdctl 2.0.3, BuildKit 0.34.2, containerd 2.4.3, and runc 1.5.3 on Fedora Linux 45 x86_64
    - Node.js v24.21.0 load generator; fixture built from docker.io/library/node:22-alpine
  verified_by:
    - Roslaan001
  execution_evidence:
    - path: evidence/container-performance/README.md
      date: 2026-12-16
    - path: evidence/foundational-local-exercises/2026-12-24.md
      date: 2026-12-24
  known_limitations:
    - The synthetic endpoint performs repeated SHA-256 operations; it is a CPU-bound fixture, not a representative application or a calibrated capacity benchmark.
    - Timing varies with host load, CPU model, Finch VM settings and runtime. Repeat runs and compare within the same environment; do not infer production capacity or an AWS sizing target.
    - The load generator allows only localhost targets, up to four concurrent requests, ten seconds, and 20,000 hash iterations per request. It creates no AWS resources and runs no user-supplied code.
    - This practice is self-assessed. Container Atlas does not receive the output or independently verify competency.
  assessment:
    mode: practical
    objective: Compare a repeatable local service workload under two CPU configurations and explain the limits of the resulting evidence.
    task: |
      Build and run the disposable container fixture with Finch, Docker or Podman. Run the bounded load generator once without an explicit CPU quota and once with a 0.5 CPU quota. Keep the duration, concurrency, and iterations identical. Record the engine and version, throughput, p50/p95/p99 latency and errors; inspect the runtime CPU setting and, where available, the container's cgroup throttling counters. Explain what the comparison supports, what could confound it, and why the numbers cannot size a production service.
    acceptance_criteria:
      - Record the container engine and version, Node version, image build command, exact runtime CPU setting, and identical workload parameters for both runs.
      - Include request count, throughput, p50, p95, p99 and error count from each generated JSON result.
      - Inspect container CPU usage and, where available, cgroup CPU quota and throttling counters; label unavailable signals rather than inventing them.
      - Support a bottleneck explanation with at least two observations and name one plausible alternative explanation such as host contention or warm-up.
      - Explain why a synthetic CPU-bound fixture, short run and local runtime cannot establish production or AWS capacity.
      - Remove only the named exercise container and image after the run; do not publish a port beyond loopback or target a non-local service.
    evidence: command-output
    evaluation: self-assessed
---

## Scope and safety

This exercise runs a small synthetic CPU-bound HTTP service in a disposable container. The examples use Finch, and the same fixture supports Docker Engine and Podman. The exercise creates **US$0 in AWS resources**. The build may download the base image. The load generator targets loopback addresses, starts requests for at most 10 seconds, allows at most four concurrent requests, and caps the work per request. It may spend up to three additional seconds draining in-flight requests. Keep the published port bound to `127.0.0.1` and use the documented load limits.

The fixture measures relative behavior in your current local environment. Host CPU contention, VM CPU allocation, thermal limits and runtime differences can affect results. The numbers are not a production capacity target.

## Build and run

From the repository root, record versions and build the fixture:

~~~console
$ finch version
$ node --version
$ finch build -t atlas-container-performance:local -f labs/container-performance/Dockerfile labs/container-performance
~~~

For Docker or Podman, replace `finch` in the commands below with the selected CLI. The [validation record](https://github.com/Roslaan001/container-atlas/blob/main/evidence/container-performance/README.md) contains separate Podman and Finch runs. Both show the expected quota and throttling signal, and both show that short-run throughput varies with the host. Use your own results for the assessment; the recorded measurements are examples, not expected answers.

Start the container, publishing only on the loopback interface:

~~~console
$ finch run --detach --name atlas-performance-baseline --publish 127.0.0.1:8080:8080 atlas-container-performance:local
$ curl --noproxy '*' --fail --max-time 4 --retry 5 --retry-all-errors --retry-delay 1 'http://127.0.0.1:8080/work?iterations=5000'
~~~

The local readiness request uses curl 7.71 or newer to retry briefly while the service starts. If it still fails, inspect the container logs and port mapping before starting the measurement. If port `8080` is already in use, choose another unused loopback port and use it for both containers. Pass the same port to the load generator with `--url=http://127.0.0.1:<port>/work`.

Run a five-second load with two concurrent requests:

~~~console
$ node labs/container-performance/load.mjs --duration=5 --concurrency=2 --iterations=5000
~~~

The output is JSON with the load window, total wall time including request drain, request count, successful throughput over total wall time, errors, and p50/p95/p99 latency. Save it outside the repository if you want a comparison record.

## Compare a CPU quota

Remove the baseline container, then start the same image with a half-CPU quota:

~~~console
$ finch rm --force atlas-performance-baseline
$ finch run --detach --name atlas-performance-limited --cpus=0.5 --publish 127.0.0.1:8080:8080 atlas-container-performance:local
$ curl --noproxy '*' --fail --max-time 4 --retry 5 --retry-all-errors --retry-delay 1 'http://127.0.0.1:8080/work?iterations=5000'
$ node labs/container-performance/load.mjs --duration=5 --concurrency=2 --iterations=5000
~~~

Keep workload arguments unchanged. Inspect the selected runtime's CPU statistics. For a Linux container with cgroup v2, `finch exec atlas-performance-limited cat /sys/fs/cgroup/cpu.max` reports the quota and period, while `cpu.stat` reports throttling counters. The path and fields vary by cgroup version and runtime; unavailable container paths are not evidence of zero throttling. `finch stats atlas-performance-limited` provides a runtime-level CPU view where supported.

Repeat each run once if the first comparison is noisy. Record the exact outputs rather than copying example values from another machine.

## Analyze the evidence

Compare both generated reports. Did throughput fall, did p95/p99 rise, or did errors appear? Does the runtime CPU view or cgroup counter support CPU saturation or throttling? Consider at least one competing explanation, such as startup warm-up or other host work. State which observation would help distinguish it.

The fixture is deliberately CPU-bound, so it cannot represent an application's network, storage, garbage collection, dependency, or request-mix behavior. A production test also needs an agreed workload model, representative environment, safety limits, user-impact guardrails and a stop plan. This short local exercise provides none of those production guarantees.

## Clean up

Remove the named exercise container and image after confirming the names:

~~~console
$ finch ps --all
$ finch rm --force atlas-performance-limited
$ finch rmi atlas-container-performance:local
$ finch ps --all
~~~

If the limited container was not created or was already removed, skip that container removal. Do not remove other containers or images. No AWS resource cleanup is required.
