---
title: Write a small safe shell script
description: Combine variables, arguments, conditions and exit statuses into a repeatable Linux diagnostic script.
sidebar:
  order: 5
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: beginner
  environment: conceptual
  competencies: [foundations.linux.scripting]
  references:
    - title: GNU Bash Reference Manual
      url: https://www.gnu.org/software/bash/manual/bash.html
    - title: ShellCheck
      url: https://www.shellcheck.net/wiki/
    - title: GNU grep exit status
      url: https://www.gnu.org/software/grep/manual/html_node/Exit-Status.html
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
  printf 'Could not confirm path exists: %s\n' "$target" >&2
  exit 1
fi
```

Make the file executable with `chmod +x check-path.sh`, then run `./check-path.sh .`. It prints `Present: .` and exits with status `0`. With no argument it prints usage and exits with status `2`. If the path cannot be confirmed, it prints a diagnostic and exits with status `1`. A broken symbolic link or inaccessible parent directory can also cause the existence check to fail.

`$#` is the number of arguments, `$0` is the script name and `$1` is the first argument. Quoting `"$target"` keeps a path containing spaces or wildcard characters as one argument to `printf`. Bash's `[[ ... ]]` conditional already suppresses word splitting and filename expansion inside the test.

## Exit status and pipelines

Programs use exit statuses to report results. A pipeline normally reports its last command's status in Bash. With `set -o pipefail`, it returns the status of the rightmost failed command, or zero if every command succeeded. Check critical operations explicitly because `set -e` has exceptions. For example, GNU grep uses different statuses for no match and an error. The following snippet assumes `log_file` names the file to check.

```bash
grep_status=0
grep -F -- 'ready' "$log_file" >/dev/null || grep_status=$?
case "$grep_status" in
  0) printf 'Found the expected marker\n' ;;
  1) printf 'Expected marker was not found\n' >&2; exit 1 ;;
  *) printf 'Could not search the file\n' >&2; exit 2 ;;
esac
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
