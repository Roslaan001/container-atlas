# GitHub account progress sync

**Status:** Accepted; deployed to the Amplify preview environment. Production cutover is pending.

## Context

Roadmap progress is stored in browser localStorage. That remains useful without an account, but it does not follow a learner to another device. Container Atlas is moving its website from Cloudflare Workers Static Assets to AWS Amplify Gen 3. Account sync uses the Amplify managed PostgreSQL backend; GitHub provides identity, not a progress database.

## Decision

- Keep localStorage as the working copy and preserve existing progress. Sync is an explicit opt-in from the roadmap.
- Use a GitHub OAuth App with no requested scopes. The server calls only `GET /user` to obtain the public numeric account ID and login. It does not request private repository access. The callback retains only a signed, 14-day HttpOnly session cookie. OAuth tokens are not written to Postgres, browser storage, or logs.
- Store one validated JSON competency map per GitHub numeric ID in Amplify Postgres. The map is capped at 300 competency entries and 32 KB per request. No email, assessment responses, repositories, or infrastructure artifacts are collected.
- Merge the higher self-reported state for each competency. A revision check makes concurrent device updates return a conflict instead of silently overwriting data. A learner can delete the stored account snapshot; deleting it leaves the local browser copy intact.
- Serve `/api/*` through Astro's Amplify server adapter. The server signs Data API requests with its AWS execution role and `service_role`; the table has no browser-role grants or policies.
- Do not call this verified competency, accreditation, or certification. Account sync preserves self-reported state only.

## Security and privacy

The session cookie is Secure, HttpOnly, SameSite=Lax, signed with a secret of at least 32 characters, and expires after 14 days. Mutating API requests require the exact same origin. There is no CORS response. The database API is called only from server code with AWS SigV4. Payloads are bounded and validated. API responses disable caching. The OAuth flow requests no scopes, so it does not request private repository access.

The server holds the no-scope GitHub access token only in memory while fetching `/user`; it never persists or logs it. Learners can revoke the OAuth app's authorization in GitHub settings.

## Deployment

The app is `container-atlas` in AWS Amplify Gen 3. Its preview is built from the monorepo root; migrations live in `apps/website/migrations/`. The first preview deployment applied the Postgres schema and built the Astro site. GitHub OAuth remains disabled until the OAuth App's client ID, client secret, and a generated session secret are configured as Amplify environment variables. Production has not been deployed.

The callback URL must be set to the final site's `/api/auth/callback` URL, and the OAuth flow requests no scopes. Set `GITHUB_CLIENT_ID` as a normal environment variable; set `GITHUB_CLIENT_SECRET` and `SESSION_SECRET` as secrets. Never put these values in source control or browser storage.

## Consequences

Learners keep the existing no-account workflow and can opt into sync. The initial sync merges local and account snapshots; later local changes sync after a short debounce. Concurrent changes require the learner to sync again. There is no server-side assessment history, public portfolio, email, or account recovery flow. Postgres backup retention is configured by the Amplify backend.
