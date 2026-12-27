---
title: Profile and compare container performance
description: Capture local CPU or heap allocation profiles and compare two fixture releases with a bounded, repeated workload.
sidebar:
  order: 27
atlas:
  type: practice
  services: [Containers]
  status: locally-tested
  reviewed_by: [Roslaan001]
  verified_by: [Roslaan001]
  last_reviewed: 2026-12-27
  level: intermediate
  environment: local
  tested_with:
    - Node.js v24.21.0 and Podman 6.2.1 on Fedora Linux 45 x86_64
    - labs/container-performance/ fixture built from docker.io/library/node:22-alpine
  execution_evidence:
    - path: evidence/container-performance-investigation/2026-12-27.md
      date: 2026-12-27
  competencies:
    - foundations.performance.load-testing
    - foundations.performance.profiling
    - foundations.performance.regression-testing
  references:
    - title: Node.js v22 command-line API, CPU and heap profiles
      url: https://nodejs.org/download/release/v22.21.0/docs/api/cli.html
    - title: Node.js HTTP API
      url: https://nodejs.org/api/http.html
  known_limitations:
    - The CPU and heap fixtures are deliberately small and synthetic; they do not represent an application or establish production capacity.
    - Native Node.js profiles describe this fixture and runtime only. Sampling and profiler overhead can alter observed behavior; a profile is evidence for investigation, not proof that one hotspot caused a user-facing symptom.
    - The release comparison intentionally adds 25% more CPU work to the candidate fixture. It demonstrates a controlled regression signal and does not model a real code change or predict production impact.
    - Verified locally with Node.js v24.21.0 and Podman 6.2.1 on Fedora Linux 45 x86_64 on 2026-12-27 (evidence/container-performance-investigation/2026-12-27.md); Finch and Docker Engine runs were not separately recorded for this comparison.
    - This practice is self-assessed. Profile files remain local and may contain source paths or workload details; do not publish or commit them.
  assessment:
    mode: practical
    objective: Use local profile and repeated release-comparison evidence to locate a fixture hotspot and classify a controlled performance change while explaining measurement limits.
    task: |
      Capture and inspect either a CPU profile or heap allocation profile from the bounded local fixture. Then run the baseline and candidate fixture releases with the same loopback workload, warm-up, duration, concurrency and runtime. Record each run, apply the declared threshold and run-range rule, classify the result, and explain what further evidence a real release decision would require.
    acceptance_criteria:
      - Record the Node.js version, profile mode or release labels, exact command, workload settings and local environment.
      - Identify one named hotspot or allocation source from a profile and explain sampling and profiler overhead limits.
      - Record all baseline and candidate runs, including p50, p95, p99, throughput and errors, and retain the comparison tool's ranges and classification.
      - Explain why the controlled 25% fixture variation and a local short-run comparison do not prove the impact or capacity of a real application release.
      - Keep target URLs on loopback, stay within the provided duration and concurrency bounds, and remove only the named containers, image and local profile files.
    evidence: command-output
    evaluation: self-assessed
---

## Scope and safety

This practice runs only a small Node.js fixture on your machine. It creates no AWS resources, uses no credentials, and sends no traffic beyond loopback. The load comparison accepts only localhost targets, limits concurrency to four workers and each test window to ten seconds. The example uses two workers, five-second measured runs and three repeats per release. Do not point it at a real service or increase its bounds to perform a stress test.

Use Node.js 22.18 or later. The supplied CPU and heap fixture tasks run directly with your local Node.js runtime. The release comparison uses Finch, Docker Engine or Podman. Save profile files under `/tmp` (or another private temporary directory); the files can reveal local source paths and should not be committed or shared without review.

## Profile a bounded fixture

Create a private output directory, then record your runtime version:

~~~console
$ mkdir -p /tmp/atlas-performance-profiles
$ node --version
~~~

Capture a CPU profile. The fixture hashes for at most five seconds and exits; Node writes the profile before exit.

~~~console
$ node --cpu-prof --cpu-prof-dir=/tmp/atlas-performance-profiles --cpu-prof-name=cpu.cpuprofile labs/container-performance/profile.mjs --mode=cpu --seconds=3
~~~

Capture a sampled heap allocation profile. The fixture allocates and retains a bounded set of small JavaScript objects, then exits. The lower sampling interval is used to make this small fixture easier to inspect; it does not make the result representative of a real service.

~~~console
$ node --heap-prof --heap-prof-dir=/tmp/atlas-performance-profiles --heap-prof-name=heap.heapprofile --heap-prof-interval=1024 labs/container-performance/profile.mjs --mode=heap --seconds=3
$ ls -lh /tmp/atlas-performance-profiles
~~~

Open the `.cpuprofile` in Chrome DevTools' Performance panel or a compatible profile viewer, and open the `.heapprofile` in the Memory panel. Identify one named function or allocation source. Explain whether it has high self time, inclusive time, or sampled allocation weight; do not treat the largest profile entry alone as proof of user impact. Native V8 CPU and heap profiling flags write a profile when the process exits; see the linked Node.js v22 CLI reference.

Repeat a profile after exactly one change to the fixture or its configuration, using the same mode, duration, runtime and workload. Compare the profile structures and the available runtime output. Do not compare absolute profile times as a production SLO.

## Compare two local releases

Build the fixture once:

~~~console
$ finch build -t atlas-container-performance:investigation -f labs/container-performance/Dockerfile labs/container-performance
~~~

Start the known baseline and candidate on separate loopback ports. They use the same image and request settings; only the candidate's supplied `ATLAS_WORK_FACTOR=1.25` intentionally performs 25% more hashing work. Each process labels its response with the selected release.

~~~console
$ finch run --detach --name atlas-performance-baseline --env ATLAS_RELEASE=baseline --env ATLAS_WORK_FACTOR=1 --publish 127.0.0.1:8080:8080 atlas-container-performance:investigation
$ finch run --detach --name atlas-performance-candidate --env ATLAS_RELEASE=candidate --env ATLAS_WORK_FACTOR=1.25 --publish 127.0.0.1:8081:8080 atlas-container-performance:investigation
$ curl --fail 'http://127.0.0.1:8080/work?iterations=5000'
$ curl --fail 'http://127.0.0.1:8081/work?iterations=5000'
~~~

Both response bodies should identify the expected release label and work factor. Run the comparison tool. It performs one warm-up per release, then three measured runs per release in alternating order. It uses the same five-second duration, two workers and 5,000 requested iterations each time. By default, a regression signal requires at least a 15% median p95 increase or throughput drop **and** the candidate median to fall outside the baseline's observed range (above baseline max for p95, or below baseline min for throughput). If results are noisy or only partly cross the threshold, the result is `inconclusive`.

~~~console
$ node labs/container-performance/compare-releases.mjs --baseline=http://127.0.0.1:8080 --candidate=http://127.0.0.1:8081 --runs=3 --duration=5 --concurrency=2 --iterations=5000 --threshold-percent=15
~~~

Keep the complete JSON output. It contains each load run, warm-ups, medians, observed min/max ranges, relative changes and the classification. Discuss p95 alongside p50, p99, throughput and errors. A `regression-signal` is a reason to investigate this fixture; a `no-regression-signal` or `inconclusive` result does not certify a real release. If runs are noisy, repeat the exercise in a quieter local environment instead of lowering the threshold to force a result.

## Clean up

Remove only the named containers and image after checking their names:

~~~console
$ finch ps --all
$ finch rm --force atlas-performance-candidate atlas-performance-baseline
$ finch rmi atlas-container-performance:investigation
$ finch ps --all
~~~

Remove only the exercise profile files when you have finished reviewing them:

~~~console
$ rm -f /tmp/atlas-performance-profiles/cpu.cpuprofile /tmp/atlas-performance-profiles/heap.heapprofile
$ rmdir /tmp/atlas-performance-profiles 2>/dev/null || true
~~~

No AWS resource cleanup is required. With Docker or Podman, replace `finch` with the selected compatible CLI and verify that its `run`, `rm` and image-removal commands use the same named resources.
