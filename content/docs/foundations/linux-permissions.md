---
title: Understand Linux users and file permissions
description: Read owner, group and mode information, interpret umask, and choose the least privilege needed for a file or process.
sidebar:
  order: 2
atlas:
  type: lesson
  status: locally-tested
  last_reviewed: 2026-12-07
  level: beginner
  environment: local
  tested_with:
    - GNU Bash 5.3.15
    - GNU Coreutils 9.11
    - Fedora Linux 45 x86_64 with Linux 7.3.10
  verified_by:
    - Roslaan001
  execution_evidence:
    - path: evidence/foundational-local-exercises/2026-12-24.md
      date: 2026-12-24
  competencies:
    - foundations.linux.permissions
  references:
    - title: chmod(1) Linux manual page
      url: https://man7.org/linux/man-pages/man1/chmod.1.html
    - title: umask(2) Linux manual page
      url: https://man7.org/linux/man-pages/man2/umask.2.html
    - title: Dockerfile USER reference
      url: https://docs.docker.com/reference/dockerfile/#user
  known_limitations:
    - Examples describe ordinary Linux mode bits and do not cover ACLs, SELinux labels, AppArmor or filesystem-specific behavior.
    - Commands were checked with GNU Coreutils on Linux; option flags such as `stat -c` differ on macOS, BSD and BusyBox systems.
---

## What you will learn

- Identify the owner, group and permission bits on a file.
- Explain read, write and execute permissions for a file and directory.
- Set permissions narrowly and understand how a process's user affects container security.

## Read a permission string

Use `ls -l file` or `stat -c '%A %a %U:%G %n' file` on GNU/Linux. The output includes a file type, then three permission groups: owner, group and everyone else.

For example, `-rwxr-x---` means a regular file where the owner can read, write and execute; the group can read and execute; and other users have no permission. The numeric form `750` encodes those same groups: `7` is read+write+execute, `5` is read+execute, and `0` is no access.

For directories, execute means search or traverse. A user needs it to access entries by name. Read allows listing names. Creating, deleting or renaming an entry requires both write and execute permissions on its containing directory, subject to other controls.

## Change permissions deliberately

`chmod u+x script.sh` adds execute permission for the owner. `chmod 640 secret.txt` sets owner read/write, group read and no access for other users. Do not make a file broadly writable or executable just to work around an ownership problem.

`umask` removes permission bits from the defaults used when new files or directories are created. It does not change existing permissions. Check the current value with:

```sh
umask
```

The value is inherited by child processes, so startup scripts and interactive shells can create files with different default access. Try the following in a fresh temporary directory. The parentheses keep the changed mask in the example's subshell.

```sh
(
  umask 027
  touch example.txt
  mkdir example-dir
  stat -c '%A %a %n' example.txt example-dir
)
```

With ordinary Linux mode bits and no inherited default ACL, expect mode `640` on the new file and `750` on the new directory. The directory keeps owner and group execute bits so those users can traverse it.

## Users in containers

File access is checked against the effective user and groups of the process. A container process that runs as root can have more authority inside its isolation boundary than a dedicated unprivileged application user. Set an appropriate user in the image or runtime and ensure application files remain readable and writable only where needed. See the [non-root container practice](/security/non-root/).

## Common mistakes and practice

- Confusing file execute with directory traversal.
- Treating `chmod 777` as a fix for ownership, mount or security-context problems.
- Assuming the host username and a container's numeric UID are automatically the same identity.
- Forgetting that `umask` affects newly created objects, not current files.

Inspect a file you own with `id`, `ls -l` and `stat`. Explain which user and group can read, change or execute it. If you change permissions, use a throwaway file and restore or remove only that file afterward. Next: [what a container actually is](/foundations/what-is-a-container/).
