# 0001: Static site, no backend

- **Status:** Accepted
- **Date:** 2026-11-19

## Context

Container Atlas is maintained by one person in their spare time, with no budget for running services. Every server, database or login system needs patching, monitoring, an on-call owner and money.

## Decision

- The website is a static [Astro](https://astro.build) + [Starlight](https://starlight.astro.build) site, hosted on free static hosting.
- Search is [Pagefind](https://pagefind.app), built into Starlight, which runs entirely in the browser.
- Learner progress, if we add it, lives in the browser's `localStorage`. There are no accounts.
- Interactive pieces (roadmap filters, incident hints, visualizers) are client-side JavaScript or plain HTML (`<details>`).

## Consequences

- Hosting is free and there is nothing to keep running.
- We cannot count completions per learner. If we need usage numbers, add privacy-friendly aggregate analytics; that is a separate decision.
- Progress does not sync between devices. That is acceptable until learners ask for it.

## Revisit when

A feature that clearly matters to learners cannot be built without a server. Write a new ADR first.
