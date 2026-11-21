# Evidence: basic versus enhanced ECR scanning

Measurements for [`content/docs/practices/ecr-scan-language-packages.md`](../../content/docs/practices/ecr-scan-language-packages.md).

The image: `python:3.13-slim` with `django==2.2`, `requests==2.19.1` and `urllib3==1.24.1` (old releases with
published CVEs).

- `basic.sh` pushes it to a repository with basic scan on push and polls until the scan is complete.
  `basic-2026-11-21.log`: 34 findings, all in OS packages (glibc 18, openssl 12, zlib 2, gcc-14 1, dpkg 1); none in
  the Python packages. Free.
- `reproduce.sh` turns Amazon Inspector on for ECR only, sets an enhanced scan-on-push rule limited to repositories
  named `atlas-scan-*`, pushes the image, waits until the number of findings stops changing, lists Inspector's own
  findings, then puts the account back as it was and checks it. `run2-2026-11-21.log`: 96 findings (CRITICAL 6,
  HIGH 34, MEDIUM 52, LOW 4): the same 34 OS findings plus django 44, urllib3 13 and requests 5. Inspector ECR was
  `DISABLED` and registry scanning `BASIC` before and after. About US$0.09 per run (one image's first scan).
- `run1-2026-11-21.log`: the first attempt. Its basic half failed (`aws ecr wait image-scan-complete` gave up with
  `ScanNotFoundException` before the scan was registered), and it stopped waiting at the first enhanced finding, so
  it reported only 1. Kept because it's what happened; `basic.sh` and the waiting in `reproduce.sh` fix both.
