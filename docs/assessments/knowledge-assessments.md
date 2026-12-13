# Knowledge assessment model

Knowledge assessments are static content in `content/assessments/*.yaml`. The website validates their shape through the Astro collection schema in `apps/website/src/content.config.ts` and builds an interactive assessment page at `/assessments/`.

## Authoring and versioning

Each assessment has a stable file name and ID, an integer `version`, category, difficulty, duration, passing score, prerequisite pages, competency references, and ordered questions. Question and option IDs must be unique within their scope. Correct option IDs must resolve to options on that question. Multiple-choice questions have one correct option; multiple-select questions have two or more.

Bump `version` whenever prompts, options, correct answers, or scoring meaningfully change. Stored history includes assessment ID and version so a learner can distinguish attempts against different content revisions. Keep remediation links canonical by referencing existing documentation pages.

## Attempt and scoring behavior

- Questions are equally weighted. A multiple-select response is correct only when it matches the complete correct set.
- The score is the percentage of questions correct, rounded to the nearest integer; the configured passing threshold controls only the knowledge-check result.
- After submission, learners see their answer, the correct answer, an explanation, and links to review material.
- The browser stores at most 100 score summaries under `atlas.assessment-attempts.v1`; answers and free-text artifacts are not retained. Learners can clear one assessment’s history.
- Assessment history is separate from `atlas.progress.v1`. A pass does not change a competency state or establish practical ability.

## Security and limits

The site is static and the answer key ships to the browser, so a motivated learner can inspect it. The assessment is a low-stakes learning check, not a secure examination or credential. Local storage can be edited, is visible to other users of the same browser profile, and does not sync across devices. Never include secrets, private repository content, or sensitive infrastructure data in assessment answers.

This first engine supports multiple-choice and multiple-select knowledge questions. It does not evaluate short technical answers, practical execution, AWS environments, or human-reviewed evidence. Those require separate assessment methods and must not be inferred from a knowledge score.
