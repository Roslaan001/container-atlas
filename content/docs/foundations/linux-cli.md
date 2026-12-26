---
title: Use the Linux command line safely
description: Navigate files, inspect text and combine small shell commands without losing track of what each command reads or changes.
sidebar:
  order: 0
atlas:
  type: lesson
  status: locally-tested
  last_reviewed: 2026-12-07
  level: beginner
  environment: local
  tested_with:
    - GNU Bash 5.3.15
    - GNU Coreutils 9.11 and GNU grep 3.12
    - Fedora Linux 45 x86_64 with Linux 7.3.10
  verified_by:
    - Roslaan001
  execution_evidence:
    - path: evidence/foundational-local-exercises/2026-12-24.md
      date: 2026-12-24
  competencies:
    - foundations.linux.cli
  references:
    - title: Bash Reference Manual
      url: https://www.gnu.org/software/bash/manual/bash.html
    - title: GNU Coreutils manual
      url: https://www.gnu.org/software/coreutils/manual/coreutils.html
    - title: GNU grep exit status
      url: https://www.gnu.org/software/grep/manual/html_node/Exit-Status.html
  known_limitations:
    - Commands were checked in a Linux shell; option availability and output formatting can differ on macOS, BusyBox and other Unix-like systems.
---

## What you will learn

- Identify your current directory and inspect files before acting on them.
- Read command pipelines from left to right and explain where their output goes.
- Check a command's exit status and avoid running an unfamiliar command with elevated privileges.

## Start with observation

The shell runs programs and connects their input, output and errors. Begin with commands that only report information:

```sh
pwd
id
ls -la
```

`pwd` prints the current working directory, `id` shows the current user and groups, and `ls -la` lists visible and hidden entries with their permissions. Output depends on your machine; these commands do not change files.

Use `cat file.txt` for a short file, `head -n 20 file.txt` or `tail -n 20 file.txt` for part of a longer file, and `find . -type f -name '*.md'` to locate Markdown files under the current directory. Quote patterns so the shell passes the pattern to `find` instead of expanding it first.

## Connect commands with a pipe

A pipe (`|`) sends one command's standard output to the next command's standard input:

```sh
printf 'pear\napple\n' | sort
```

This prints `apple` followed by `pear`. `printf` writes the two lines; `sort` reads them and orders them. A pipe does not make the first command's output disappear into a file. Use `>` only when you intend to replace a file, and `>>` only when you intend to append to it.

## Read success and failure

After a command finishes, `$?` contains its exit status. Zero conventionally means success; non-zero signals an error or another result defined by that program.

For this example, work in a fresh temporary directory. Create a sample file there so you know which result to expect.

```sh
printf 'first\nneedle found\nlast\n' > file.txt
grep -n 'needle' file.txt
printf 'grep exit status: %s\n' "$?"
```

The command prints `2:needle found` and exits with status `0`. Change the pattern to `missing` and GNU `grep` returns `1` for no match. Try a filename that does not exist and it returns `2` for an error. Read `$?` immediately because each subsequent command replaces it. In a script, use `if grep -q ...; then` to branch on a match and check the exit status if you need to distinguish no match from an error.

## Common mistakes and safe habits

- **Running from the wrong directory:** check `pwd` before a relative path or file-changing command.
- **Unquoted paths:** use `"$file"` so spaces and wildcard characters in a variable do not split or expand unexpectedly.
- **Confusing output redirection:** `>` overwrites its destination. Inspect the command and target before using it.
- **Using `sudo` by reflex:** understand what a command changes and why it needs extra privileges before elevating it.
- **Copying a command you do not understand:** read each option in its manual page with `man command` or the project's official documentation.

## Practise

From a directory containing a few text files, use `pwd`, `find`, `head` and a pipeline to list and inspect files. Then explain which commands only read data and which operator could overwrite data. Do not run destructive commands as an exercise.

Next: [inspect processes and signals](/foundations/linux-processes/) and [understand users and file permissions](/foundations/linux-permissions/).
