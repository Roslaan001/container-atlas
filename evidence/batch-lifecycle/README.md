# Evidence: AWS Batch Fargate Lifecycle, Array Job Sweep, and Controlled Failure

This directory contains reproducible test code, infrastructure automation, captured logs, and empirical telemetry for:
- [`content/docs/batch/architecture.md`](../../content/docs/batch/architecture.md)
- [`content/docs/batch/array-jobs.md`](../../content/docs/batch/array-jobs.md)
- [`content/docs/batch/fargate-vs-ec2.md`](../../content/docs/batch/fargate-vs-ec2.md)
- [`content/docs/batch/troubleshooting.md`](../../content/docs/batch/troubleshooting.md)
- [`content/docs/incidents/batch-exit-code-failure.mdx`](../../content/docs/incidents/batch-exit-code-failure.mdx)

---

## 1. Experiment Overview & Artifacts

- `reproduce-batch.sh`: Automated bash execution harness featuring automated state polling, array job sweep verification via CloudWatch logs, and guaranteed teardown via bash `trap`.
- `run-2026-11-23.log`: Verbatim execution log captured from AWS `eu-west-2` (London) on 2026-11-23. Sensitive AWS account IDs masked.

### Experimental Phases Executed:
1. **Experiment A (Single Job Lifecycle)**: Submitted `atlas-single-job` (`f7cb2b64-2040-47f1-b152-e60cd7d28ebb`). Observed the complete job state transition: `SUBMITTED` (+2s) $\rightarrow$ `RUNNABLE` (+5s) $\rightarrow$ `STARTING` (+19s) $\rightarrow$ `RUNNING` (+22s) $\rightarrow$ `SUCCEEDED` (+51s).
2. **Experiment B (Array Job Sweep)**: Submitted `atlas-array-sweep` (`f5f56df5-e0fa-43c0-8c02-647372f7ffb8`) with `arrayProperties.size: 3`. Verified parallel execution across distinct host IPs (`ip-10-98-1-72`, `ip-10-98-1-76`, `ip-10-98-1-65`), individual child indexing via `$AWS_BATCH_JOB_ARRAY_INDEX` (`0`, `1`, `2`), and aggregate completion (`SUCCEEDED: 3` in 52s).
3. **Experiment C (Controlled Failure Reproduction)**: Submitted `atlas-failed-job` (`b3134c06-6d84-4460-b9db-6f5bb4944a93`) with container override running `exit 1`. Observed transition from `RUNNABLE` $\rightarrow$ `STARTING` $\rightarrow$ `RUNNING` $\rightarrow$ `FAILED` with `exitCode: 1` and `statusReason: Essential container in task exited`.

---

## 2. Empirical Telemetry & Directly Measured Latency

| Experiment & Job ID | State Transitions Observed | Elapsed To Start | Total Runtime | Final State & Exit Code | CloudWatch Log Stream |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **Job A: Single Lifecycle**<br>`f7cb2b64-2040-47f1-b152-e60cd7d28ebb` | `SUBMITTED` (+2s)<br>`RUNNABLE` (+5s)<br>`STARTING` (+19s)<br>`RUNNING` (+22s)<br>`SUCCEEDED` (+51s) | **20.9s** | **26.4s** | `SUCCEEDED`<br>(Code `0`) | `atlas-batch-job-def/default/965ff298e5d8482db5786e1829762f5f` |
| **Job B: Array Sweep (3 Tasks)**<br>`f5f56df5-e0fa-43c0-8c02-647372f7ffb8` | `SUBMITTED` (+3s)<br>`PENDING` / `RUNNABLE: 3` (+10s)<br>`RUNNING: 3` (+45s)<br>`SUCCEEDED: 3` (+52s) | **~35s** | **~17s** | `SUCCEEDED: 3`<br>(All Code `0`) | Child 0: `.../6c1d2a0e5f3a4ad0b3a7a1955847477e`<br>Child 1: `.../f1e09d98182c4f3d9d3dcb82c5b6ff0e`<br>Child 2: `.../a1389eaf270c48ec98343d53865e3c32` |
| **Job C: Failure Reproduction**<br>`b3134c06-6d84-4460-b9db-6f5bb4944a93` | `SUBMITTED` (+2s)<br>`RUNNABLE` (+5s)<br>`STARTING` (+18s)<br>`RUNNING` (+21s)<br>`FAILED` (+47s) | **~19s** | **~26s** | `FAILED`<br>(Code `1`) | `atlas-batch-job-def/default/d72ed0be1a1c49fcb7c129a39f013ac9` |

---

## 3. Financial Reconciliation & Cost Accounting

- **Region**: `eu-west-2` (London)
- **Experiment Date**: 2026-11-23
- **Total Compute Resources Used**: 5 task executions (0.25 vCPU, 512 MiB RAM each).
- **Billing Data Status**: **Arithmetic Estimate based on official published AWS rates**.

### Itemized Charges:
1. **Fargate Compute**:
   - 5 tasks running for ~26 seconds each = 130 task-seconds = 0.0361 task-hours.
   - vCPU: $0.0361 \times 0.25 = 0.0090\text{ vCPU-hours} \times \$0.04656 = \$0.00042$
   - RAM: $0.0361 \times 0.5 = 0.0181\text{ GB-hours} \times \$0.00511 = \$0.00009$
   - *Compute Subtotal*: **$0.00051 USD**
2. **Public IPv4 Addresses**:
   - 5 task ENIs active for ~1 minute each = 0.0833 IP-hours $\times \$0.005 = \$0.00042$
   - *IPv4 Subtotal*: **$0.00042 USD**
3. **CloudWatch Logs**:
   - Log ingestion: < 50 KB = $0.00003
   - *Logs Subtotal*: **$0.00003 USD**

**Total Estimated Experiment Cost**: **$0.00096 USD (~$0.001 USD)**  
*(Remaining authorized sprint budget: $49.966 USD)*

---

## 4. Complete Resource Inventory & Cleanup Status

| Resource Type | Resource Identifier | Region | Ownership | Cleanup Verification Status |
| :--- | :--- | :--- | :--- | :--- |
| **Batch Compute Environment** | `atlas-batch-fargate-ce` | `eu-west-2` | ContainerAtlas | **DELETED** (0 active CEs) |
| **Batch Job Queue** | `atlas-batch-jq` | `eu-west-2` | ContainerAtlas | **DELETED** (0 active JQs) |
| **Batch Job Definition** | `atlas-batch-job-def:1`, `:2` | `eu-west-2` | ContainerAtlas | **INACTIVE** (Deregistered) |
| **IAM Execution Role** | `atlas-batch-execution-role` | Global / IAM | ContainerAtlas | **DELETED** |
| **Network Interfaces (ENIs)** | Task ENIs (Fargate) | `eu-west-2` | ContainerAtlas | **DETACHED & REMOVED** |
| **Public IPv4 Addresses** | Ephemeral task IPs | `eu-west-2` | ContainerAtlas | **RELEASED** |
