# Container Atlas Forge MVP

Forge is a client-only, deterministic incident lab served at `/forge/` by the existing Astro website. Its scenarios and command interpreter live in `apps/website/src/forge/scenarios.ts`; the route provides the catalogue, terminal, evidence workspace, investigation form, and assessment report. It makes no AWS calls and executes no host shell commands.

## Run locally

From the repository root:

```sh
npm install
npm run dev -w @container-atlas/website
```

Open `http://localhost:4321/forge/`. A challenge can be opened directly with `?scenario=k8s-crashloop`, `?scenario=ecs-health-check`, or `?scenario=resource-exhaustion`. The site can also be built with `npm run build -w @container-atlas/website`. Challenge completion and best scores are saved in browser `localStorage` under `container-atlas-forge-v1`.

## Add a scenario

Add a `Scenario` object to `scenarios` with its metadata, mission, hints, diagnosis and evidence options, remediation options, and supported command list. Extend `runCommand` with deterministic command matches for the scenario's pre-fix and post-fix states. The shared evaluator scores diagnosis (25), evidence (20), remediation (25), recovery verification (20), and written explanation (10), with a five-point deduction per hint. A successful fix requires the correct diagnosis and remediation, at least two evidence points, and an explanation of at least 35 characters. Recovery is only available after a supported health command is run against the fixed state.

## Current scope and next step

The command surface is intentionally curated and output is a deterministic training fixture. It is not a shell, cloud API, Kubernetes API, professional certification, or isolated execution sandbox. The next step toward real labs would be a separate control plane that provisions short-lived, per-learner environments behind strict IAM boundaries, network isolation, quotas, cleanup timers, audit logging, and server-side result validation. The browser UI should continue to treat that service as an explicit environment adapter rather than executing learner commands locally.

## Screenshots

- [Forge home and catalogue](forge-screenshots/01-forge-home.png)
- [Kubernetes incident workspace](forge-screenshots/02-kubernetes-workspace.png)
- [Simulated assessment report](forge-screenshots/03-assessment-report.png)
- [Mobile ECS workspace](forge-screenshots/04-mobile-workspace.png)

## Verification

The website test suite includes deterministic failure/recovery fixtures, unsupported shell command handling, and assessment scoring checks. A browser walkthrough also exercised the Kubernetes journey: open scenario, inspect logs, submit diagnosis/evidence/remediation, apply the simulated fix, verify with `kubectl get pods`, and open the 100/100 report. The full site build completed successfully with Astro's output directed to an isolated `.forge-dist` directory to avoid contention with the shared `dist` output.
