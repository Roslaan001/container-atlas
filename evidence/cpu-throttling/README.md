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
