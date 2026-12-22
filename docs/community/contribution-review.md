# Contribution proposal review

This workflow covers issue proposals for incidents, labs, and other focused contributions. A proposal is an intake request. It is not permission to create AWS resources, an agreement to merge a pull request, or a promise to publish content.

## Proposal states

Maintainers record the current state in a comment on the proposal issue. Labels are not required for the workflow.

| State | Maintainer action | Issue state |
| --- | --- | --- |
| **Needs triage** | Check project fit, duplication, scope, evidence, safety, and review capacity. | Open |
| **Needs information** | Ask specific questions or identify missing evidence. Keep the issue open; there is no automatic timeout. | Open |
| **Accepted for a focused PR** | Record the agreed scope, acceptance criteria, validation, and any cost or permission boundaries. This accepts work on that scope only. | Open until the linked PR merges or the proposal is otherwise resolved |
| **Declined** | Give a short reason and, where useful, state what change could make a later proposal viable. | Close after explaining the decision |
| **Withdrawn or superseded** | Note the contributor's request or link the replacement issue. | Close |

There is no response-time guarantee. If work is accepted but no PR is opened, the issue remains a proposal; acceptance does not imply that a maintainer will implement it.

## Triage checklist

Before accepting a proposal, check:

- It fits the project's current contribution scope and does not duplicate existing content, competencies, or scenarios.
- The learner or engineering outcome and acceptance criteria are specific enough to review.
- Technical claims have primary references. Incident and lab evidence is real, reproducible where claimed, and sanitized.
- The proposed validation can be done safely with available tools and review capacity.
- Security, privacy, permissions, network access, cost, setup, and cleanup are understood. A proposal never authorizes billable AWS work.

If information is missing, ask for only the evidence needed to make the decision. Never ask a contributor to post credentials, customer data, private repository content, or sensitive infrastructure details in a public issue.

## Decision comment templates

Copy and edit the relevant template. Do not leave bracketed prompts in the final comment.

### Needs information

```text
**Triage: needs information**

Before this proposal can be reviewed, please clarify:
- [specific question or missing evidence]

Please keep private infrastructure details and credentials out of this public issue. The proposal remains open while this is being clarified.
```

### Accepted for a focused PR

```text
**Triage: accepted for a focused PR**

Agreed scope:
- [small, bounded change]

Acceptance criteria:
- [observable result a reviewer can check]

Validation and evidence:
- [tests, references, or real execution evidence required]

Safety and cost boundaries:
- [permissions, data, resources, estimated cost, and cleanup; or “none”]

If you choose to proceed, open one focused PR, link this issue, and complete the contributor checklist. This accepts only the scope above; it does not authorize billable AWS resources or guarantee merge or publication.
```

### Declined

```text
**Triage: declined**

Reason:
- [brief project-fit, duplication, evidence, safety, or capacity reason]

[Optional: what would need to change for a future proposal to be considered.]
```

## Pull request and closeout

1. Link the accepted proposal from the PR. Use `Closes #<issue>` only when the PR implements the agreed scope and meeting its acceptance criteria resolves the proposal.
2. Review the PR using the maintainer checklist in the PR template. Record technical findings and requested changes in the PR; don't treat form completeness or CI success as proof that technical claims are correct.
3. Check references, evidence provenance, security and privacy, accessibility, version assumptions, competency mapping, and tests. For labs, also verify the resource inventory, cost assumptions, permissions, cleanup, and cleanup verification.
4. Merge only after the proposal's acceptance criteria are met. If the PR is materially out of scope, request a revised proposal or split the work; do not silently expand the accepted scope.
5. Set content trust metadata only to the level supported by the evidence. Independent review, sole-maintainer review, local execution, and AWS execution are separate claims. If the project has only one registered maintainer, use the explicit sole-maintainer review mode when that maintainer reviews a page; do not present it as independent review. Update reviewer and contributor records when the work meets their rules.
6. If the proposal is declined, withdrawn, or replaced, leave a brief issue comment before closing it. If accepted work is abandoned, update the issue so the status is clear rather than leaving an unexplained open proposal.
