---
title: "Linux administration: services, SSH, logs and resources"
description: A safe first look at systemd services, packages, environment, SSH, logs, disk and memory.
sidebar:
  order: 4
atlas:
  type: lesson
  status: draft
  last_reviewed: 2026-12-07
  level: beginner
  environment: conceptual
  competencies: [foundations.linux.admin]
  references:
    - title: systemd systemctl manual
      url: https://www.freedesktop.org/software/systemd/man/latest/systemctl.html
    - title: journalctl manual
      url: https://www.freedesktop.org/software/systemd/man/latest/journalctl.html
    - title: OpenSSH manual pages
      url: https://www.openssh.com/manual.html
    - title: Ubuntu package management documentation
      url: https://ubuntu.com/server/docs/package-management
  known_limitations:
    - Commands and service names differ across distributions; these examples are for systemd-based Linux and should be adapted to a disposable local VM.
---

## Learning objectives

- Check whether a service exists, is active and has recent errors.
- Connect to a remote host with SSH using an approved identity.
- Read environment, disk and memory information without changing the host.
- Know where package-manager commands differ between Linux distributions.

## Services and logs

On many server distributions, **systemd** is PID 1 and manages services (also called units). `systemctl status` is an inspection command. Avoid starting, stopping or enabling services on a machine you do not own.

```sh
systemctl status ssh
journalctl -u ssh --since '15 minutes ago' --no-pager
```

On Debian and Ubuntu the service is commonly `ssh`; on some other distributions it is `sshd`. A sample status includes an `Active:` line. `active (running)` means systemd currently considers the process running; it does not prove the application is reachable or healthy.

Use `journalctl -u NAME` to filter the system journal for a unit. A permission error may require administrator access, but first confirm the host and purpose. Do not make `sudo` the default diagnostic prefix.

## Packages and environment

Package managers install signed software from configured repositories and track files they own. Examples include `apt` on Debian-derived systems, `dnf` on Fedora/RHEL-family systems, and `apk` on Alpine. Their commands and package names are not interchangeable. Read-only examples include `apt search curl`, `dnf info curl`, and `apk info curl`; they show package metadata available to the configured repositories. Installation and repository updates change the host, so use only the distribution's documented update process on a system you are authorized to administer. Avoid piping an unreviewed internet script to a root shell.

```sh
command -v curl
printf 'PATH=%s\n' "$PATH"
```

Environment variables are values inherited by a process at startup. The `env` command can display them, so do not paste its output into tickets or chat: it may include credentials or private configuration. `printenv PATH` prints just the search path.

## SSH safely

SSH encrypts a remote terminal and authenticates the server and client. Confirm the hostname and expected host-key fingerprint through a trusted channel. Never disable host-key checking simply to get past a warning. Use keys managed for your account, limit permissions on private key files, and follow your organisation's access process.

```sh
ssh -o BatchMode=yes user@example.invalid 'hostname; id'
```

`example.invalid` is a reserved example name and will not connect. Replace it only with a host you are authorised to access. `BatchMode=yes` avoids an interactive password prompt in this illustration.

## Disk and memory clues

```sh
df -h
free -h
```

`df` reports filesystem space; `free` summarizes memory and swap. A filesystem can be out of inodes even when bytes remain (`df -i`). Linux uses otherwise idle memory for cache, so low “free” memory alone is not proof of pressure; inspect available memory and application behavior too.

## Common mistakes and troubleshooting

- A missing unit name is not the same as a stopped service; check `systemctl list-units --type=service` and the distribution's package docs.
- Logs may be in journald, a file, or a container runtime. Check the service's configured logging destination.
- `df` can show space free while a deleted file remains open. `lsof +L1` may identify open deleted files if installed and permitted.
- SSH `Permission denied` can mean the wrong user/key or server policy. `Host key verification failed` is a server-identity problem; investigate before changing known-host entries.

## Security and exercise

Do not inspect secrets or expose environment output. On a local test VM, record the state of one harmless service, read its recent journal entries, and compare `df -h`, `df -i`, and `free -h`. Then write down which command changed state (none of these examples should).

Next: [write a small shell script](/foundations/shell-scripting/).
