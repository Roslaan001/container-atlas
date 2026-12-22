# GitHub account progress sync

**Status:** Accepted; the D1 database and schema are provisioned. Worker activation still needs the GitHub OAuth app and Worker secrets.

## Context

Roadmap progress is currently stored in browser localStorage. That remains useful without an account, but it does not follow a learner to another device. The site is deployed as Cloudflare Workers Static Assets, so the smallest hosted addition is a same-origin Worker API with Cloudflare D1. GitHub provides identity; it is not used as a progress database.

## Decision

- Keep localStorage as the working copy and preserve existing progress. Sync is an explicit opt-in from the roadmap.
- Use a GitHub OAuth App with no requested scopes. GitHub describes the no-scope token as read-only access to public information; this application calls only `GET /user` to obtain the public numeric account ID and login. It does not request private repository access. The callback then retains only a signed, 14-day HttpOnly session cookie. OAuth tokens are not written to D1, browser storage, or logs.
- Store one validated JSON competency map per GitHub numeric ID in D1. The map is capped at 300 known-format competency entries and 32 KB per request. No email, assessment responses, repositories, or infrastructure artifacts are collected.
- Merge the higher self-reported state for each competency. Use a D1 revision check so a concurrent device update returns a conflict instead of silently overwriting data. A learner can delete the stored account snapshot; deleting it leaves the local browser copy intact.
- Serve `/api/*` through the Worker and route all other requests through the existing static assets binding. If secrets or D1 are absent, `/api/auth/status` reports unavailable and the UI keeps local progress and portable export available.
- Do not call this verified competency, accreditation, or certification. Account sync preserves self-reported state only.

## Security and privacy

The session cookie is Secure, HttpOnly, SameSite=Lax, signed with a secret of at least 32 characters, and expires after 14 days. Mutating API requests require the exact same origin. There is no CORS response. D1 queries are parameterized. Payloads are bounded and validated. API responses disable caching. The OAuth flow requests no scopes, so it does not request private repository access.

The Worker currently holds the no-scope GitHub access token only in memory while fetching `/user`; it never persists or logs it. Learners can review and revoke the OAuth app’s authorization in GitHub settings. GitHub documents a token revocation API for OAuth app owners; an immediate revocation attempt may be rejected for newly created tokens, so this implementation does not add an unreliable callback dependency.

## Deployment setup

1. Create a GitHub OAuth App with callback `https://container-atlas.abdulsomad005.workers.dev/api/auth/callback`. Request no scopes.
2. The dedicated D1 database `container-atlas-progress` is provisioned in the Worker’s Cloudflare account and bound as `DB` in `apps/website/wrangler.jsonc`.
3. The remote `0001_learner_progress.sql` migration has been applied for this deployment. For a new Cloudflare account, apply migrations from `apps/website` with `wrangler d1 migrations apply container-atlas-progress --remote`.
4. Set `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, and `SESSION_SECRET` as Worker secrets with `wrangler secret put`. Generate the session secret out of band with at least 32 random characters. Never put these values in source control or browser storage.
5. Deploy with the existing `npm run deploy -w @container-atlas/website` workflow. Until the OAuth app and secrets are configured, account sync remains unavailable by design.

## Costs and operational limits

D1 is a new external service dependency. Cloudflare’s current free tier includes daily read/write and total storage limits; requests can fail when limits are reached. This feature stores a small account snapshot rather than lab output. Review the current [D1 pricing and limits](https://developers.cloudflare.com/d1/platform/pricing/) before enabling it for production. No billable AWS resource is created. GitHub documents the no-scope permissions in its [OAuth scopes guide](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/scopes-for-oauth-apps) and token revocation in the [OAuth applications API](https://docs.github.com/en/rest/apps/oauth-applications).

## Consequences

Learners can keep the existing no-account workflow and can opt into sync. The initial sync merges local and account snapshots; subsequent local changes sync after a short debounce. Concurrent changes require the learner to sync again. There is no server-side assessment history, public portfolio, email, or account recovery flow. D1 backup/retention and account erasure operations remain the deployment operator’s responsibility beyond the in-product row deletion.
