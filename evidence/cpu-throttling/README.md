# Evidence: CPU limits and throttling

`reproduce-fargate.sh` measures the same CPU work in Fargate tasks of different sizes. The EKS measurements come from the `cpu-*` pods in `../eks/manifests-round2.yaml`, run **one at a time** (running them together on one node makes them compete and gives misleading results). `app/work.py` reads cgroup v1 or v2.

**Cost:** a few US cents. Read the script header first.

## Results (2026-11-19, eu-west-2; wall times from the 2nd and 3rd of three runs)

| Platform | Limit | Wall time | Inside-container view |
|---|---|---|---|
| Fargate | 0.25 vCPU task | 2.4 s | `nproc`=2, CPU quota `-1`, 0 throttled periods |
| Fargate | 0.5 vCPU task | 1.2 s | same |
| Fargate | 1 vCPU task | 0.58 s | same |
| EKS (c6a.large) | 1 CPU | 0.51 s | `cpu.max` 100000 100000, 0 throttled |
| EKS | 500m | 1.0 s | 10 of 10 periods throttled |
| EKS | 250m | 2.0–2.1 s | 15–17 of ~20 periods throttled |
| EKS | 1 CPU, 4 workers | 3.0 s | every period throttled |

Fargate tasks of the same size ran on different processors: Intel Xeon Platinum 8259CL, Intel Xeon 6975P-C, AMD EPYC 9R14.

## Why parallel workers cost more CPU (2026-11-21)

`reproduce-workers.sh` runs every case inside **one** 1-vCPU Fargate task, so they share a processor, and prints the
CPU topology. `app/work.py` takes `PIN=k` to restrict the process to the first k CPUs. Output:
`workers-2026-11-21.log` (Intel Xeon 6975P-C; `cpu0` and `cpu1` are siblings on core 0). One worker used 0.36 s of
CPU; two and four workers pinned to one CPU used 0.71 s and 1.40 s; spread over both hyperthreads they used 1.05 s
and 2.03–2.12 s, about 1.5× as much for the same work.

`laptop-2026-11-21.txt`: the same work on a laptop, five runs per case. CPU time varied from 0.72 to 1.15 s without
any limit, and throttled runs fell in the same range, which is why laptop numbers aren't used on the page.
