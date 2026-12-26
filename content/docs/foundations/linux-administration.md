---
title: "Linux administration: services, SSH, logs and resources"
description: A safe first look at systemd services, packages, environment, SSH, logs, disk and memory.
sidebar:
  order: 4
atlas:
  type: lesson
  status: reviewed
  reviewed_by: [Roslaan001]
  last_reviewed: 2026-12-26
  level: beginner
  environment: conceptual
  competencies: [foundations.linux.admin]
  references:
    - title: systemd systemctl manual
      url: https://www.freedesktop.org/software/systemd/man/latest/systemctl.html
    - title: journalctl manual
      url: https://www.freedesktop.org/software/systemd/man/latest/journalctl.html
    - title: OpenSSH client configuration manual
      url: https://man.openbsd.org/ssh_config
    - title: Ubuntu Server package management
      url: https://ubuntu.com/server/docs/how-to/software/package-management/
    - title: DNF command reference
      url: https://dnf.readthedocs.io/en/latest/command_ref.html
    - title: Alpine Package Keeper handbook
      url: https://docs.alpinelinux.org/apk.html
    - title: df(1), GNU Coreutils manual page
      url: https://man7.org/linux/man-pages/man1/df.1.html
    - title: free(1), procps manual page
      url: https://man7.org/linux/man-pages/man1/free.1.html
    - title: lsof(8), upstream manual page
      url: https://man.archlinux.org/man/lsof.8
  known_limitations:
    - Commands and service names differ across distributions; these examples are for systemd-based Linux and should be adapted to a disposable local VM.
---

Use a disposable Linux VM with systemd and a regular user account. You should be comfortable opening a terminal and running basic shell commands. You only need an authorised remote host if you choose to try the SSH example.

## Learning objectives

- Check whether a service exists, is active and has recent errors.
- Connect to a remote host with SSH using an approved identity.
- Read environment, disk and memory information without changing the host.
- Know where package-manager commands differ between Linux distributions.

## Services and logs

On many server distributions, **systemd** runs as PID 1 and manages services. A service is one kind of systemd unit. Use `systemctl status` to inspect its runtime state.

```sh
systemctl list-unit-files --type=service --no-pager
systemctl status ssh.service --no-pager
journalctl -u ssh.service --since '15 minutes ago' --no-pager
```

On Debian and Ubuntu the unit is commonly `ssh.service`. On other distributions it may be `sshd.service`. Find the installed name with the first command, then use it in the other two. In the `Active:` line, `active (running)` means systemd sees a running service. Check application health and reachability separately.

The journal command shows entries for that unit from the last 15 minutes. An empty result can mean there were no recent entries, the service logs elsewhere, or your account has limited journal access. Confirm the logging destination and ask the administrator about journal access if needed.

## Packages and environment

Package managers install software from configured repositories and track the files they manage. Each distribution defines how it verifies package or repository signatures. To look up curl without installing a package, use `apt search curl` on Debian or Ubuntu, `dnf --cacheonly info curl` on Fedora or RHEL-family systems with a populated cache, or `apk search -e curl` on Alpine. Results depend on the available repository metadata. Follow your distribution's documented update and installation process when you administer a host.

```sh
command -v curl
printf 'PATH=%s\n' "$PATH"
```

A child process inherits its parent's exported environment variables. Here, `command -v` shows how the shell resolves `curl`, and `printf` displays the current search path. Inspect specific variables because a full `env` dump may include credentials or private configuration.

## SSH safely

SSH encrypts the connection, verifies the server's identity with its host key, and authenticates your account. Confirm the hostname and expected host-key fingerprint through a trusted channel. Use your organisation's access process to establish trust in the host key and choose an approved identity.

```sh
ssh -o BatchMode=yes user@example.invalid 'hostname; id'
```

Replace `example.invalid` and `user` with the hostname and account you are authorised to use. `BatchMode=yes` disables interactive prompts, including password entry and host-key confirmation. This example assumes your client already trusts the host key and can authenticate without prompting.

## Disk and memory clues

```sh
df -h
free -h
```

`df -h` reports filesystem space and `df -i` reports inode usage. A filesystem can run out of inodes for new files while bytes are still available. `free -h` summarises memory and swap. The `available` column estimates how much memory is available to start new applications without swapping. Check application behaviour if you suspect pressure.

## Common mistakes and troubleshooting

- If a unit is reported missing, check `systemctl list-unit-files --type=service` and the distribution's package docs to distinguish an incorrect unit name or missing package from an inactive service.
- If `df` still shows space in use after a large file was deleted, a process may have it open. `lsof +L1` lists open files with no remaining directory links, subject to the processes your account can inspect.
- SSH `Permission denied` can mean the wrong user/key or server policy. `Host key verification failed` is a server-identity problem; investigate before changing known-host entries.

## Exercise

On your local test VM, record the unit name and runtime state of a service, then look for its recent journal entries. Record available bytes and inodes for one filesystem and the available memory for the VM. Explain which observation would help you investigate an application that cannot create a file. Keep any private paths and raw log content out of your notes.

Next: [write a small shell script](/foundations/shell-scripting/).
