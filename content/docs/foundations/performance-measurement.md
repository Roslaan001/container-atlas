---
title: Measure and explain container performance
description: Design a bounded load test, distinguish saturation from application bottlenecks, and compare a change against a repeatable baseline.
sidebar:
  order: 26
atlas:
  type: lesson
  status: draft
  last_reviewed: 2026-12-24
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
  known_limitations:
    - The examples on this page describe a test design and expected observations. The linked exercises document their own environment and test evidence.
---

Before you start, learn how [CPU limits and throttling](/foundations/cpu-limits/) affect a process and how to [interpret an HTTP response](/foundations/dns-http-tls/). By the end, you should be able to design a bounded measurement, decide when a profile would resolve an ambiguity, and write a comparison another engineer can repeat.

## Define the baseline and the limit

Write down the endpoint, initial state, workload duration, concurrent clients, resource limits, and criteria for stopping the test. Use a fixture you control. Keep the generator and the target's measurements distinct. A saturated client can create a plateau even when the service still has capacity.

Record successful requests per second, the error and timeout counts, and a latency distribution. A median can stay healthy while slow requests push the p95 beyond the service objective. Record the number of samples, especially when comparing tail percentiles over short runs. Include a warm-up and hold it constant when comparing the results.

## Turn a pattern into a testable explanation

Suppose that throughput plateaus and p95 rises under a fixed request pattern. This is a hypothetical result.

- Check request outcomes and the load generator first. Timeouts are user outcomes and need to be counted even when they produce no successful response latency.
- Compare container CPU usage and the **change** in cgroup throttling counters over the test interval. A cumulative counter by itself cannot tell you whether throttling coincided with the slow requests.
- If CPU is busy and the slowdown is repeatable, collect a CPU profile during the same representative load. A hot stack identifies where sampled execution time went. It does not establish that a network or queueing delay was caused by that stack.
- If the retained heap grows across comparable runs, investigate allocation and retention with the runtime's memory tools. A CPU profile cannot settle a memory-retention question.

## Compare one change

Keep the scenario, image inputs, platform, limits and measurement window constant. Run the baseline and the candidate multiple times. Report the run-to-run spread alongside representative results. If the spread is as large as the apparent gain, collect more evidence before calling it a regression or an improvement.

Make a small table comparing requests per second, p95, errors and the resource signal relevant to the hypothesis. Explain which measurements would support a rollback. Keep the workload settings and raw measurements with the comparison so another learner can rerun the experiment.

Start with [measure container performance under bounded load](/practices/container-performance-load-test/). Then [profile and compare two versions](/practices/container-performance-investigation/). Save the baseline, the change you made, the results and the limits of your conclusion as portfolio evidence.
