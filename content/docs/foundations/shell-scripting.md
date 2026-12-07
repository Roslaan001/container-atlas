---
title: Write a small safe shell script
description: Combine variables, arguments, conditions and exit statuses into a repeatable Linux diagnostic script.
sidebar:
  order: 5
atlas:
  type: lesson
  status: draft
  last_reviewed: 2026-12-07
  level: beginner
  environment: conceptual
  competencies: [foundations.linux.scripting]
  references:
    - title: GNU Bash Reference Manual
      url: https://www.gnu.org/software/bash/manual/bash.html
    - title: ShellCheck
      url: https://www.shellcheck.net/wiki/
  known_limitations:
    - Examples use Bash syntax and are not POSIX sh scripts.
---

## Learning objectives

- Read a script from its interpreter line through its exit status.
- Use quoted variables, arguments and conditions to handle common failures.
- Know when `set -e` is insufficient for reliable error handling.

## A small diagnostic script

Save this as `check-path.sh`. It observes a path supplied by the caller; it does not modify it.

```bash
#!/usr/bin/env bash
set -u

if [[ $# -ne 1 ]]; then
  printf 'Usage: %s PATH\n' "$0" >&2
  exit 2
fi

target=$1
if [[ -e "$target" ]]; then
  printf 'Present: %s\n' "$target"
else
  printf 'Missing: %s\n' "$target"
  exit 1
fi
```

Make the file executable with `chmod +x check-path.sh`, then run `./check-path.sh .`. Expected output is `Present: .`. Running it with no argument prints usage and exits with status 2; a nonexistent path prints `Missing: PATH` and exits 1. This expected output follows the script and has not been reported as a test run.

`$#` is the number of arguments, `$0` is the script name and `$1` is the first argument. Quoting `"$target"` preserves spaces and prevents wildcard expansion. `[[ ... ]]` is a Bash conditional syntax.

## Exit status and pipelines

Programs conventionally return zero for success and nonzero for failure. A pipeline normally reports its last command's status in Bash; `set -o pipefail` makes a pipeline fail if an earlier command fails too. For critical steps, check the operation explicitly instead of assuming `set -e` handles every conditional and pipeline correctly.

```bash
set -o pipefail
if ! grep -q 'ready' "$log_file"; then
  printf 'Expected marker was not found\n' >&2
  exit 1
fi
```

In a fuller script, validate that `log_file` was set and that the file is readable before using it. ShellCheck can find many quoting and portability mistakes, but it does not prove a script is safe or correct.

## Common mistakes and safe practice

- Unquoted `$variable` can split on whitespace and expand wildcard characters.
- `rm -rf "$variable"` can be destructive even when quoted. Prefer scripts that inspect first and require an explicit, validated target before deletion.
- `set -e` has exceptions in tests, `&&`/`||` lists, and command substitutions; understand status flow.
- Do not store passwords, tokens or private keys in scripts or shell history.
- A shebang such as `#!/usr/bin/env bash` asks `env` to locate Bash through `PATH`; the target system must have Bash installed.

## Exercise and troubleshooting

Adapt the script to reject a directory when a regular file is expected (`-f`). Then add a second argument for a marker string and report whether `grep -Fq` finds it. Test a filename containing spaces. Check `printf '%s\n' "$?"` immediately after each run. Do not test with sensitive files.

Next: [understand the networking model](/foundations/networking-model/).
