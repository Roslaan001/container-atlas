# Local practical activity evidence

**Status:** Accepted for the initial learner-facing implementation
**Date:** 2026-12-22

## Context

Competency progress and practical work need separate records. A learner can report a completed practice without that report becoming independent verification. The current account-sync API stores only the four competency progress states. Expanding its persistence schema would require a separate migration and deployment review.

## Decision

The roadmap lets a learner record completion of a mapped practice, lab, or incident against one competency. A record may include selected assessment criteria, a short note, and an optional public HTTPS artifact link. Each record stores its activity route, competency ID, criteria text snapshot, timestamp, and `learner-reported` provenance.

Records live in browser storage under a separate versioned key. Learners can export and import a bounded JSON backup, remove individual records, or clear the ledger. Imports and portfolio selection are checked against the current published activity-to-competency mapping and current criterion text. A learner may selectively include records in the JSON, Markdown, or standalone HTML portfolio exports. The portfolio presents their learner-reported provenance and requires a review acknowledgement before download. Public links reject credentials, signed query strings, fragments, and common private or infrastructure endpoints.

Recording an activity moves `not-started` or `learning` progress to `practised`. It does not promote progress to `demonstrated`. That state remains explicitly self-reported until Container Atlas has a real independent assessment and verification workflow.

## Consequences

- The existing progress format and account database remain unchanged.
- Activity records do not sync between devices. Separate export and import controls provide an interim transfer path.
- Browser storage and learner-provided links are not proof of identity, execution, authorship, or competence.
- The ledger and portfolio are not evidence upload services. Learners must not include secrets or private infrastructure data in notes or public links.
- A future account-sync migration must preserve provenance, define deletion and retention behavior, and avoid representing these records as independently verified.
