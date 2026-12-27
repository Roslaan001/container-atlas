---
title: Compare and harden local container security controls
description: Capture baseline and least-privilege container evidence, then explain what the configured controls do and what they cannot prove.
sidebar:
  order: 22
atlas:
  type: practice
  status: locally-tested
  reviewed_by: [Roslaan001]
  verified_by: [Roslaan001]
  last_reviewed: 2026-12-27
  level: intermediate
  environment: local
  tested_with:
    - Finch a7d1a28055983643f2c9f3362d02f3868274fe11 on Fedora Linux 45 x86_64, nerdctl 2.0.3, containerd 2.4.2, runc 1.5.3
    - docker.io/library/alpine:3.22 (sha256:49340b346798875b5592e5d420241f2f9cfba5f47e62ebb1446a1b34734e898f)
  execution_evidence:
    - path: evidence/container-isolation-controls/2026-12-27.md
      date: 2026-12-27
  competencies:
    - foundations.container.isolation-controls
    - foundations.namespaces.inspect
    - docker.security.optimize
    - security.runtime.non-root
  references:
    - title: Finch run command reference
      url: https://runfinch.com/docs/cli-reference/finch_run/
    - title: Linux capabilities manual page
      url: https://man7.org/linux/man-pages/man7/capabilities.7.html
  known_limitations:
    - This is a local evidence exercise and self-review. It does not upload evidence, automatically validate the learner's host policy, or verify a competency.
    - The exercise does not test a custom seccomp, AppArmor, or SELinux profile, and does not establish how ECS or EKS configures those controls.
    - Runtime versions and operating systems differ. Record observations from the exact runtime used; do not substitute expected output for observed evidence.
    - Verified locally with Finch on Fedora Linux 45 x86_64 on 2026-12-27 (evidence/container-isolation-controls/2026-12-27.md); Docker Engine substitution was not separately recorded.
---

## Scenario

You are reviewing whether a small local container can run with fewer privileges. The runtime's defaults are unknown, and a teammate proposes using privileged mode because a process was denied an operation.

Compare process evidence before and after dropping all Linux capabilities and enabling no-new-privileges. Then verify the effective UID, read-only root filesystem, and an explicitly writable temporary path in a separate run. Explain what each result shows, identify which controls the exercise did not verify, and recommend a safe next step for a real workload.

The exercise runs locally with Finch or Docker, creates no cloud resources, and costs **US$0 in AWS**. The image pull uses local network bandwidth and disk. Do not use a production image or mount sensitive host paths.

## Prerequisites and setup

- Complete [what a container is](/foundations/what-is-a-container/) and [Linux users and file permissions](/foundations/linux-permissions/).
- Install and start Finch or Docker. Use a Linux runtime that supports --cap-drop and --security-opt no-new-privileges.
- Record runtime version, host OS, and CPU architecture.
- Confirm the image name is not being used as a security assumption; record the resolved digest after pulling.

For Finch:

~~~console
$ finch version
$ finch pull docker.io/library/alpine:3.22
$ finch image inspect docker.io/library/alpine:3.22
~~~

For Docker, replace finch with docker. If either command does not support the flags below, stop and record the runtime limitation rather than weakening the host or running with extra privilege.

## Investigation

Run the baseline and record the five status fields:

~~~console
$ finch run --rm docker.io/library/alpine:3.22 sh -c 'grep -E "^(CapInh|CapPrm|CapEff|CapBnd|NoNewPrivs):" /proc/self/status'
~~~

Now run with all capabilities dropped and no-new-privileges enabled:

~~~console
$ finch run --rm --cap-drop=ALL --security-opt no-new-privileges docker.io/library/alpine:3.22 sh -c 'grep -E "^(CapInh|CapPrm|CapEff|CapBnd|NoNewPrivs):" /proc/self/status'
~~~

Compare the observed output. The hardened process should show zero effective capabilities and NoNewPrivs: 1. Other capability fields may depend on the runtime and host. If the observed output contradicts the expectation, keep the output, check the runtime's version-specific documentation, and report the discrepancy; do not edit the output or mark the check as passed.

### Questions to investigate

1. Which capability fields changed, and what does each field represent at a high level?
2. What does no-new-privileges prevent? Which existing privileges does it leave alone?
3. Why does this output not prove which seccomp filter was loaded?
4. What host evidence would you need to show that AppArmor or SELinux is enforcing a policy?
5. What application test would establish that dropping capabilities did not break required behavior?

### Runtime identity and writable paths

Check a root process against a read-only root filesystem. This separates the filesystem control from permissions on an unprivileged process:

~~~console
$ finch run --rm --user 0:0 --read-only \
    --tmpfs /tmp:rw,nosuid,nodev,noexec,size=16m,mode=1777 \
    docker.io/library/alpine:3.22 sh -c '
      if touch /root/atlas-readonly-check 2>/dev/null; then
        rm -f /root/atlas-readonly-check
        echo "unexpected: root filesystem accepted a write"
        exit 1
      else
        echo "root filesystem write denied"
      fi
      touch /tmp/atlas-writable-check && rm /tmp/atlas-writable-check
      echo "explicit tmpfs write succeeded"
    '
~~~

Now check that an explicitly selected non-root UID can use the declared temporary path:

~~~console
$ finch run --rm --user 10001:10001 --read-only \
    --tmpfs /tmp:rw,nosuid,nodev,noexec,size=16m,mode=1777 \
    docker.io/library/alpine:3.22 sh -c '
      printf "uid=%s gid=%s\\n" "$(id -u)" "$(id -g)"
      test "$(id -u)" -ne 0
      touch /tmp/atlas-writable-check && rm /tmp/atlas-writable-check
      echo "non-root tmpfs write succeeded"
    '
~~~

The numeric UID is a runtime setting for this command, not a claim that a production image handles arbitrary UIDs correctly. A production check should also test the actual application image, its file ownership, a non-privileged listening port, and any platform-specific UID policy. The local output does not prove OpenShift Security Context Constraints or ECS/EKS task configuration.

Do not attempt to escape the container, probe another host workload, change host policy, or test on production systems. A denied operation can have several causes; do not call it a seccomp denial without evidence that separates the other controls.

## Evidence to retain

Keep the following locally or in a repository you control:

- Runtime name/version, OS, architecture, and image digest.
- Exact baseline and hardened commands.
- Both unedited outputs.
- A short explanation of capabilities versus seccomp, no-new-privileges, and Linux Security Modules.
- One application-specific behavior check and its result.
- The root read-only-filesystem result and the non-root UID and tmpfs-write result.
- The runtime or host evidence that would be needed to verify seccomp and LSM enforcement.
- One limitation in transferring the local result to ECS or EKS.

Do not submit credentials, private paths, host identifiers, or sensitive infrastructure details. Container Atlas does not receive these outputs.

## Acceptance criteria

- The baseline and hardened runs are reproducible on the named local runtime.
- The report includes CapEff and NoNewPrivs from both runs and explains any runtime-specific differences.
- The learner distinguishes capabilities, seccomp, no-new-privileges, and AppArmor/SELinux rather than treating them as one control.
- The report identifies an application behavior check and does not claim the host's seccomp or LSM policy was verified without host evidence.
- The report distinguishes a read-only root filesystem from a non-root UID and confirms the declared writable path separately.
- No privileged mode, AWS credentials, AWS resources, or sensitive host mounts are used.

## Self-review

This practice is a structured investigation, not an automated evaluator. A self-review or peer review can assess the report against the acceptance criteria. It does not change a competency to independently demonstrated, and local output is not proof of the learner's identity or of AWS service configuration.
