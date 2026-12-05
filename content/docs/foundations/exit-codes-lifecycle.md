---
title: Exit codes and the container lifecycle
description: What a container's exit code can and cannot tell you, why 126 and 127 often don't come from your program at all, and what orchestrators do when a container exits.
sidebar:
  order: 3
atlas:
  type: lesson
  status: locally-tested
  verified_by: [Roslaan001]
  last_reviewed: 2026-11-19
  level: beginner
  environment: local
  tested_with:
    - Podman 6.1.3 (rootless) with crun, on Linux 7.3
    - python:3.13-alpine image
  competencies:
    - foundations.exit-codes.interpret
  references:
    - title: signal(7), Linux manual page
      url: https://man7.org/linux/man-pages/man7/signal.7.html
    - title: Bash reference manual, exit status
      url: https://www.gnu.org/software/bash/manual/html_node/Exit-Status.html
    - title: podman-run(1), exit status
      url: https://docs.podman.io/en/latest/markdown/podman-run.1.html
    - title: Amazon ECS stopped task errors
      url: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/stopped-task-errors.html
  known_limitations:
    - The ECS and EKS behaviour in this lesson was reproduced on Fargate and on EKS Auto Mode in eu-west-2 on 2026-11-19; the evidence is in the "It keeps restarting" incident.
    - 'Local output was produced with Podman. Docker''s CLI documents the same exit statuses (125, 126, 127); we didn''t run Docker. Finch was run on 2026-11-21 and returned 1 for all three (evidence/finch in the repository).'
---

A container's life is short to describe: it's **created**, its main process **runs**, and when that process ends the container has **exited**. Nothing keeps a plain container alive except its main process. When the process exits, the container is done.

That makes the **exit code** the first piece of evidence in almost every "my container won't stay up" investigation. This lesson shows what it can tell you, and the cases where it misleads.

## The example application

`billing-sync` is a small job: it reads a database URL from the environment, does its work, and exits.

```python title="app.py"
import os, sys
print("billing-sync starting", flush=True)
db_url = os.environ["DATABASE_URL"]
print(f"connected to {db_url.split('@')[-1]}", flush=True)
print("sync complete, 0 records changed", flush=True)
```

## Five ways to exit

Every case below was run with `podman run`. After each run, `podman inspect` shows what the runtime recorded about the container.

### 0: it worked, and then it ended

```console
$ podman run -e DATABASE_URL=postgres://app:secret@db.internal:5432/billing localhost/billing-sync:demo
billing-sync starting
connected to db.internal:5432/billing
sync complete, 0 records changed
$ echo $?
0
```

Exit code 0 means success. It also means **the container is over**. For a job, that's correct. For a web service, exiting with 0 is still a bug: the process wasn't supposed to finish.

### 1: the program failed

```console
$ podman run localhost/billing-sync:demo
billing-sync starting
Traceback (most recent call last):
  File "/app/app.py", line 3, in <module>
    db_url = os.environ["DATABASE_URL"]
             ~~~~~~~~~~^^^^^^^^^^^^^^^^
  File "<frozen os>", line 717, in __getitem__
KeyError: 'DATABASE_URL'
$ podman inspect … --format '{{.State.ExitCode}}'
1
```

Codes from 1 up to 125 are chosen by the program. Python exits with 1 on an unhandled exception. The code says "something failed". The **logs** say what.

### 2: also the program, with its own meaning

```console
$ podman run localhost/billing-sync:demo python /app/main.py
python: can't open file '/app/main.py': [Errno 2] No such file or directory
$ echo $?
2
```

The program was `python`, and it started fine. Python itself exits with 2 when it can't open the script. Many tools use 2 for "wrong usage". Program-defined codes only mean what that program says they mean.

### 127 and 126: the program never started

A typo in the command:

```console
$ podman run localhost/billing-sync:demo pyhton /app/app.py
Error: crun: executable file `pyhton` not found in $PATH: No such file or directory: OCI runtime attempted to invoke a command that was not found
$ echo $?
127
```

An entrypoint script that was committed without the executable bit:

```console
$ podman run --entrypoint /app/entrypoint.sh localhost/billing-sync:demo
Error: crun: the path `/app/entrypoint.sh` exists but it is not executable: Operation not permitted: OCI permission denied
$ echo $?
126
```

Now look at what the runtime recorded for those two containers:

```console
$ podman inspect … --format 'ExitCode={{.State.ExitCode}} Error={{.State.Error}}'
ExitCode=0 Error=crun: executable file `pyhton` not found in $PATH: No such file or directory: OCI runtime attempted to invoke a command that was not found
ExitCode=0 Error=crun: the path `/app/entrypoint.sh` exists but it is not executable: Operation not permitted: OCI permission denied
```

**The container's exit code is 0**, because no process ever ran to produce one. The 127 and 126 you saw came from the `podman run` **command**, which follows the shell convention: 127 means "command not found" and 126 means "found but can't be executed". Docker's CLI uses the same numbers, plus 125 when the CLI or daemon itself failed.

**Not every runtime does.** We ran the same three failures with Finch (nerdctl 2.0.3, on Linux): a bad option, a file that isn't executable and a misspelled command all ended with exit status **1**, with the reason only in the error message (`exec: "pyhton": executable file not found in $PATH`). The application's own exit code still came through unchanged. If a script or CI step decides what went wrong from 125, 126 or 127, check which runtime it runs under.

So "exit code 127" can mean two different things depending on where you read it: the CLI's status, or the exit code of a shell *inside* the container that failed to find a command. Always note which one you are looking at.

### 128 and up: killed by a signal

When a process is ended by a signal, the convention is 128 plus the signal number:

| Code | Signal | Typical cause |
|---|---|---|
| 130 | 2, `SIGINT` | Ctrl+C in an interactive container |
| 137 | 9, `SIGKILL` | Memory limit, or a stop that timed out. See [the exit 137 incident](/incidents/exit-code-137/). |
| 139 | 11, `SIGSEGV` | The process crashed with a segmentation fault, often native code or a library built for a different environment |
| 143 | 15, `SIGTERM` | A normal, polite stop that the process honoured |

The 137 and 143 cases are reproduced in the [exit 137 incident](/incidents/exit-code-137/). The 130 and 139 rows come from the signal numbers in signal(7) and were not reproduced for this page.

## Reading an exit code: a checklist

1. **Did the process start at all?** Look for runtime errors: `State.Error` locally, a `stoppedReason` starting with `CannotStartContainerError` or `ResourceInitializationError` on ECS, or a last state with reason `StartError` on Kubernetes. If the process never started, its exit code means nothing. The same command typo produced **127** from `podman run`, **no exit code** on ECS, and **128** with `StartError` on EKS.
2. **Was it a signal?** Above 128, subtract 128 and look up the signal. Then find out who sent it: the kernel (memory), the orchestrator (a stop), or a crash.
3. **Otherwise it's the program's own code.** Read the logs. 0 means it finished. Anything else means the program says it failed.

## What orchestrators do when a container exits

A container you start by hand stays exited. Orchestrators react:

| Platform | What happens when the main process exits |
|---|---|
| `docker run` / `podman run` | Nothing, unless you set a restart policy such as `--restart=on-failure`. |
| ECS service | The task stops, and the service starts a replacement, even after exit code 0. In our test with the deployment circuit breaker on, the service gave up after three stopped tasks and marked the deployment as failed. |
| ECS one-off task (`RunTask`) | The task stops. Nothing restarts it. |
| Kubernetes Deployment | The kubelet restarts the container in place, waiting longer after each exit (`CrashLoopBackOff`), also after exit code 0. |
| Kubernetes Job | Exit 0 completes the Job. Failures are retried up to `backoffLimit`. |

This is why "it exits immediately" looks so different from one platform to another. The [Container exits immediately incident](/incidents/container-exits-immediately/) shows the same failing image on ECS and EKS.

For memory kills, architecture mismatches, and graceful termination, continue with [Diagnose common container failures from evidence](/foundations/diagnose-container-failures/).

## Check yourself

<details>
<summary>An ECS task's container shows exitCode 1 and the logs end with "KeyError: 'DATABASE_URL'". Did the image pull, the network or IAM fail?</summary>

No. Exit code 1 and a Python traceback mean the image was pulled, the container started, and the program itself failed. Look at the task definition's environment variables and secrets, not at ECR, networking or the execution role.

</details>

<details>
<summary>Your CI pipeline runs <code>docker run my-tests</code> and reports "exit status 127". The tests didn't run. Where do you look first?</summary>

At the command in the image or in the pipeline: 127 means a command wasn't found. Check whether it came from the `docker run` CLI (the image's entrypoint or command doesn't exist) or from a shell script inside the container (a missing tool). The error text printed just before the exit tells you which.

</details>
