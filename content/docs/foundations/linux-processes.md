---
title: Inspect Linux processes and signals
description: Find a process, distinguish its state from its exit status, and understand how termination signals matter to containers.
sidebar:
  order: 1
atlas:
  type: lesson
  status: locally-tested
  last_reviewed: 2026-12-07
  level: beginner
  environment: local
  tested_with:
    - GNU Bash 5.3.15
    - procps-ng 4.0.6
    - Fedora Linux 45 x86_64 with Linux 7.3.10
  verified_by:
    - Roslaan001
  execution_evidence:
    - path: evidence/foundational-local-exercises/2026-12-24.md
      date: 2026-12-24
  competencies:
    - foundations.linux.processes
    - foundations.exit-codes.interpret
  references:
    - title: procps-ng ps manual
      url: https://man7.org/linux/man-pages/man1/ps.1.html
    - title: kill(1) Linux manual page
      url: https://man7.org/linux/man-pages/man1/kill.1.html
    - title: signal(7) Linux manual page
      url: https://man7.org/linux/man-pages/man7/signal.7.html
    - title: Docker run init process and signal behavior
      url: https://docs.docker.com/reference/cli/docker/container/run/#specify-an-init-process
  known_limitations:
    - The examples use a Linux process model and Bash; process tools and signal handling differ on non-Linux systems.
    - Container PID 1 behavior depends on the runtime and init process; this lesson introduces the signal concepts but does not test a container runtime.
---

## What you will learn

- Read a process ID, parent process ID and process state from `ps`.
- Send a signal to a process you own and distinguish a graceful request from forced termination.
- Explain why a container entry process must handle shutdown signals.

## Find a process

Linux represents a running program as a process. `ps` takes a snapshot; it is not a live stream:

```sh
ps -eo pid,ppid,stat,comm --sort=pid | head
```

The columns are the process ID (`pid`), parent ID (`ppid`), state (`stat`) and short command name (`comm`). A process has one parent except for system-level reparenting; a process tree helps connect a service to the shell or supervisor that started it.

For a changing view, `top` or `ps` can be used repeatedly. Do not infer that a process is healthy just because it exists; inspect its logs, exit status and the behavior it is meant to provide.

## Signals request a process action

Signals are notifications delivered to a process. `TERM` asks a process to stop and gives it a chance to finish work. `KILL` cannot be caught or ignored and stops it immediately, so use it only when graceful shutdown has failed and you understand the consequence.

Try signal handling only on a process you start yourself:

```sh
sleep 60 &
pid=$!
printf 'Started my sleep process as PID %s\n' "$pid"
kill -TERM "$pid"
status=0
wait "$pid" || status=$?
printf 'Wait status: %s\n' "$status"
```

`$!` records the last background process started by this shell. `wait` reports how that child ended. Bash commonly reports `143` (128 plus signal number 15) when `TERM` ends the process. A program that handles `TERM` can exit with its own status after cleaning up. Do not use a guessed PID with `kill`.

## Why containers care

The process configured as a container's entry point is normally PID 1 in its process namespace. An init process can take that role and forward signals to the application. Container platforms send a stop signal and wait for the configured grace period before forcefully terminating the task or pod. If PID 1 does not pass the signal to the application or reap child processes correctly, shutdown can be delayed or interrupted.

The [graceful shutdown practice](/practices/handle-sigterm/) shows an application-level pattern. The [exit-code lesson](/foundations/exit-codes-lifecycle/) explains how signal termination appears in runtime evidence.

## Practise

Start a long-running `sleep` process from your own shell, record its PID, inspect it with `ps -p "$pid" -o pid,ppid,stat,comm`, send `TERM`, and wait for it. Repeat with a small program that handles `TERM` if available. Record what the program logs before exiting. Never target a process you did not start.
