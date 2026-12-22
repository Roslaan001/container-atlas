# 0002: Portfolio sharing stays learner-controlled

- **Status:** Accepted for the current portfolio export
- **Date:** 2026-12-19

## Context

The portfolio reads competency progress and knowledge-assessment summaries from browser storage. The current website is a static Astro site deployed as Cloudflare static assets; it has no account system, API, or database. Downloaded files can be published elsewhere, but Container Atlas cannot remove copies from other people's devices or revoke a file already downloaded.

Portfolio data can identify a learner and describe their work. The platform must not imply independent verification, expose assessment answers, or publish any information before the learner reviews and chooses it.

## Decision

- Keep portfolio preparation entirely in the browser. Do not send portfolio data to Container Atlas or add it to analytics.
- Require the learner to select each competency entry and assessment summary individually. Evidence links and identity fields remain optional and must be reviewed before download.
- Include only assessment summaries; never include selected answers, correct answers, explanations, or private assessment content.
- Label learner progress and assessment outcomes as self-reported. The export is not a certification and does not independently verify practical skill.
- Describe sharing accurately: a learner can delete a file or remove it from a destination they control, but Container Atlas cannot revoke downloaded copies or cached copies.
- Do not describe the current downloadable export as a hosted or revocable public profile.

## Consequences

- Learners can create different exports for different audiences without creating an account or transferring personal data to the platform.
- The static deployment remains inexpensive and has no new profile database or credentials to secure.
- The platform does not provide a managed public URL, access controls, expiry, or server-side revocation.

## Revisit when

If learners need managed share links, write a separate architecture decision before adding storage or authentication. It must define ownership and recovery, access-token handling, deletion and expiration, abuse limits, data retention, cache behavior, operating cost, and security review. A public link must not include assessment answers or private infrastructure artifacts.
