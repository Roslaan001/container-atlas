# Evidence: Dockerfile optimisation

Measurements for [`content/docs/foundations/dockerfile-optimisation.md`](../../content/docs/foundations/dockerfile-optimisation.md).

`reproduce.sh` builds the page's four versions (naive, naive with `.dockerignore`, ordered on `-slim`, multi-stage
non-root) three times each with Podman, and records image size, first-build time (`--no-cache`), rebuild time after
a one-line change to `app/main.py`, and the user each image runs as. Local only, no AWS. The page doesn't keep its
application code, so `app/main.py` is a minimal Flask app with the same two routes; the dependencies, the 200 MB of
test fixtures and the Dockerfiles are the page's.

`run-2026-11-21.log` is the output (Intel Core i7-8850H, Podman 6.2.0). Image sizes matched the page's first
measurements exactly (1,363, 1,154, 138 and 141 MB); the page now shows the three-run ranges for the timings.

**Why the multi-stage rebuild is slower.** Timing each step of a multi-stage rebuild after a code change (same day,
same machine) showed every cached step taking milliseconds, but each of the two `FROM python:3.13-slim` lines
taking about 1.6 s while Podman checked the registry for the base image; in the single-stage build `FROM` took
about 10 ms. With `--pull=never` the multi-stage rebuild took 2.06 s, against 5.32 s with the default pull policy.
