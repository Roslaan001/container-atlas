---
title: Measure and explain container performance
description: Design a bounded load test, distinguish saturation from application bottlenecks, and compare a change against a repeatable baseline.
sidebar:
  order: 26
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  environment: conceptual
  level: intermediate
  competencies:
    - foundations.performance.load-testing
    - foundations.performance.profiling
    - foundations.performance.regression-testing
  references:
    - title: Control Group v2 CPU controller
      url: https://docs.kernel.org/admin-guide/cgroup-v2.html
    - title: Node.js v22 command-line API and profiling flags
      url: https://nodejs.org/download/release/v22.21.0/docs/api/cli.html
    - title: Node.js guide to heap snapshots
      url: https://nodejs.org/learn/diagnostics/memory/using-heap-snapshot
    - title: Grafana k6 documentation on open and closed load models
      url: https://grafana.com/docs/k6/latest/using-k6/scenarios/concepts/open-vs-closed/
  known_limitations:
    - The examples on this page describe a test design and expected observations. The linked exercises document their own environment and test evidence.
---

Before you start, learn how [CPU limits and throttling](/foundations/cpu-limits/) affect a process and how to [interpret an HTTP response](/foundations/dns-http-tls/). By the end, you should be able to design a bounded measurement, decide when a profile would resolve an ambiguity, and write a comparison another engineer can repeat.

## Define the baseline and the limit

Write down the endpoint, initial state, workload duration, request pattern, resource limits, and criteria for stopping the test. Use a fixture you control. If each worker waits for its current request to finish before starting the next, the offered request rate can drop as the service slows down. With a test scheduled at a fixed arrival rate, record how much of that schedule the generator actually delivers. Monitor the generator separately from the target, since a saturated generator can create a throughput plateau even if the service still has capacity.

Record successful requests per second, counts of errors and timeouts, and a latency distribution. State which outcomes the latency samples include. A median can stay healthy while slow requests push the 95th percentile (p95) beyond the service objective. Record the sample count, especially when comparing tail percentiles over short runs. Use the same warm-up for each version and keep it separate from the measured window.

## Turn a pattern into a testable explanation

Suppose that throughput plateaus and p95 rises under a fixed request pattern. This is a hypothetical result.

- Check request outcomes and the load generator first. Timeouts are user outcomes and need to be counted even when they produce no successful response latency.
- Compare container CPU usage and the change in cgroup throttling counters over the test interval. On cgroup v2, sample `nr_throttled` and `throttled_usec` in `cpu.stat` before and after the run when the fields are available. A rise shows throttling during that interval. Use time-aligned latency and resource samples to investigate whether it explains the slow requests.
- If CPU is busy and the slowdown is repeatable, collect a CPU profile in a separate run under the same load so profiler overhead stays out of the baseline comparison. A hot stack identifies where the profiler sampled CPU execution. Compare it with request timing and resource signals before attributing user-facing delays to that code.
- If live heap grows during repeated intervals at the same load, use a heap profile to investigate allocation sites and heap snapshots to see what still holds references to objects.

## Compare one change

Decide what change in latency, throughput or errors would matter before the test. Vary one thing and keep the workload, platform, resource limits and measurement window constant. Run the baseline and the candidate multiple times, alternating the order where practical. Report the run-to-run spread. Treat a difference within ordinary run-to-run variation as inconclusive.

Make a small table comparing requests per second, p95, errors and the resource signal relevant to the hypothesis. Explain which measurements would support a rollback. Keep the workload settings and raw measurements with the comparison so another learner can rerun the experiment.

Start with [measure container performance under bounded load](/practices/container-performance-load-test/). Then [profile and compare two versions](/practices/container-performance-investigation/). Save the baseline, the change you made, the results and the limits of your conclusion as portfolio evidence.
