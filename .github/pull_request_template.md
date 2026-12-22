## What this changes

<!-- One or two sentences. -->

## Linked issue

<!-- Replace N with the issue number to auto-close it on merge to main, or remove this section if there isn't one. -->
Closes #
<!-- Use this only when the PR implements the proposal's agreed scope and acceptance criteria. Otherwise, reference the issue without auto-closing it. -->

## Checklist

- [ ] `npm run check` passes locally.
- [ ] `npm run check:examples` passes for changes to labs, evidence, scripts, or workflows.
- [ ] Commands, logs and error output on changed pages come from something I actually ran, or are clearly marked as documented-only.
- [ ] `status`, `last_reviewed` and `tested_with` reflect what I actually did. Nothing is marked `aws-verified` unless it was run in AWS.
- [ ] New technical claims link to a primary source.

## Maintainer review checklist

Maintainers complete this section during technical review. Follow the [proposal review workflow](https://github.com/Roslaan001/container-atlas/blob/main/docs/community/contribution-review.md) for accepted scope and issue closeout. See [Reviewing a page](https://github.com/Roslaan001/container-atlas/blob/main/CONTRIBUTING.md#reviewing-a-page) and the [lab safety standard](https://github.com/Roslaan001/container-atlas/blob/main/content/docs/about/lab-safety.md).

- [ ] The change matches the agreed proposal and has clear acceptance criteria.
- [ ] Technical claims, version assumptions, and references have been checked against primary sources.
- [ ] Evidence is traceable to the stated environment; sensitive identifiers and secrets are removed.
- [ ] For labs: required permissions, resource inventory, cost, setup, validation, cleanup, and cleanup verification are safe and consistent.
- [ ] Content status and verification metadata match the evidence; CI lint results are not treated as a local or AWS run.
- [ ] The reviewer is independent of the page authors; `reviewed_by` and contributor records are updated when the review is complete.
