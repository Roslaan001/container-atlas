// Container Atlas sandbox broker: GitHub login, 60-minute leases on sandbox AWS accounts, console and
// CLI sign-in, and the "your IP only" load balancer rule. See docs/adr/0004-hosted-sandbox.md.
import { assumeRole, consoleUrl, invokeCleanup, readBudget, setLearnerIp, type Credentials } from './aws.ts';
import { cookie, hmacHex, readCookie, sameHex, sign, verify } from './cookie.ts';
import { consoleDestination, countdown, esc, page, RULES } from './html.ts';
import { credentialSeconds, eligibility, ipRule, LIMITS, roleSessionName } from './rules.ts';

interface BrokerResult<T> { results: T[] }
interface BrokerStatement {
	bind(...values: unknown[]): BrokerStatement;
	first<T>(): Promise<T | null>;
	all<T>(): Promise<BrokerResult<T>>;
	run(): Promise<unknown>;
}
interface BrokerDatabase { prepare(sql: string): BrokerStatement; batch(statements: BrokerStatement[]): Promise<unknown> }

export interface Env {
	DB: BrokerDatabase;
	AWS_ACCESS_KEY_ID: string;
	AWS_SECRET_ACCESS_KEY: string;
	GITHUB_CLIENT_ID: string;
	GITHUB_CLIENT_SECRET: string;
	SESSION_SECRET: string;
	CALLBACK_SECRET: string;
	SANDBOX_REGION: string;
	MANAGEMENT_REGION?: string;
	MANAGEMENT_ACCOUNT_ID: string;
	CLEANUP_FUNCTION: string;
	BUDGET_NAME: string;
	DAILY_SESSION_CAP: string;
	/** Comma-separated GitHub logins for a closed beta. Empty or unset: open to everyone eligible. */
	BETA_TESTERS?: string;
	SITE_URL: string;
	/** When true, stop learner traffic but keep the cleanup callback available during D1 export. */
	MIGRATING?: string;
}

interface User { id: number; login: string }
interface Lease {
	id: string;
	account_id: string;
	github_id: number;
	github_login: string;
	started_at: number;
	expires_at: number;
	ended_at: number | null;
	client_ip: string | null;
	account_status?: string;
	account_note?: string | null;
}

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const SESSION_COOKIE = 'atlas_session';
const STATE_COOKIE = 'atlas_oauth';

const broker = (env: Env): Credentials => ({ accessKeyId: env.AWS_ACCESS_KEY_ID, secretAccessKey: env.AWS_SECRET_ACCESS_KEY });
const redirect = (to: string, headers: Record<string, string> = {}) => new Response(null, { status: 303, headers: { location: to, ...headers } });
const clientIp = (req: Request) => req.headers.get('cf-connecting-ip') ?? '';

async function currentUser(req: Request, env: Env): Promise<User | null> {
	return verify<User>(readCookie(req.headers.get('cookie'), SESSION_COOKIE), env.SESSION_SECRET);
}

async function activeLease(env: Env, githubId: number): Promise<Lease | null> {
	return env.DB.prepare(`SELECT leases.*, accounts.status AS account_status, accounts.note AS account_note
		FROM leases JOIN accounts ON accounts.id = leases.account_id
		WHERE leases.github_id = ?1 AND leases.ended_at IS NULL`).bind(githubId).first<Lease>();
}

function learnerRole(env: Env, accountId: string) {
	return `arn:aws:iam::${accountId}:role/AtlasLearner-eu-west-2`;
}

async function learnerCredentials(env: Env, lease: Lease, now = Date.now()): Promise<Credentials> {
	return assumeRole(broker(env), env.SANDBOX_REGION, {
		roleArn: learnerRole(env, lease.account_id),
		sessionName: roleSessionName(lease.github_login),
		seconds: credentialSeconds(now, lease.expires_at),
		sourceIdentity: `github-${lease.github_id}`,
	});
}

async function allowIp(env: Env, lease: Lease, ip: string): Promise<boolean> {
	const next = ipRule(ip);
	if (!next) return false;
	const previous = lease.client_ip ? ipRule(lease.client_ip) : null;
	const creds = await assumeRole(broker(env), env.SANDBOX_REGION, {
		roleArn: `arn:aws:iam::${lease.account_id}:role/AtlasBroker-eu-west-2`,
		sessionName: 'atlas-broker',
		seconds: 900,
	});
	await setLearnerIp(creds, env.SANDBOX_REGION, next, previous);
	await env.DB.prepare('UPDATE leases SET client_ip = ?1 WHERE id = ?2').bind(ip, lease.id).run();
	return true;
}

/** End a lease and hand its account to the cleanup function. */
async function endLease(env: Env, lease: Lease, reason: string, now = Date.now()): Promise<void> {
	await env.DB.batch([
		env.DB.prepare('UPDATE leases SET ended_at = ?1, end_reason = ?2 WHERE id = ?3 AND ended_at IS NULL').bind(now, reason, lease.id),
		env.DB.prepare("UPDATE accounts SET status = 'cleaning', updated_at = ?1 WHERE id = ?2 AND lease_id = ?3").bind(now, lease.account_id, lease.id),
	]);
	await invokeCleanup(broker(env), env.MANAGEMENT_REGION ?? 'eu-west-1', env.CLEANUP_FUNCTION, { mode: 'clean', account_id: lease.account_id, lease_id: lease.id });
}

// --- Pages ---------------------------------------------------------------------------------------

async function home(req: Request, env: Env, notice = ''): Promise<Response> {
	const user = await currentUser(req, env);
	const msg = notice ? `<div class="box warn">${esc(notice)}</div>` : '';
	if (!user) {
		return page('Sandbox', `
<h1>Hands-on AWS, nothing to set up</h1>
<p>Get a real AWS account for an hour to work through the Container Atlas sandbox labs for Amazon ECS and AWS Lambda. It's free and needs no AWS account or card. Sign in with GitHub so we can enforce the limits below.</p>
${msg}
${RULES}
<p><a class="btn" href="/login">Sign in with GitHub</a></p>
<p class="muted">We store your GitHub user ID and login, your session times, and the IP address you allow through the load balancer. Nothing else. Sessions are logged in AWS CloudTrail under your GitHub user ID.</p>`, env.SITE_URL);
	}
	const lease = await activeLease(env, user.id);
	if (!lease) {
		return page('Sandbox', `
<h1>Start a sandbox session</h1>
<p>Signed in as <strong>${esc(user.login)}</strong>. <a href="/logout">Sign out</a></p>
${msg}
${RULES}
<form method="post" action="/start"><button type="submit">Start a 60-minute session</button></form>
<p class="muted">Then follow a lab: <a href="${esc(env.SITE_URL)}/sandbox/">the sandbox labs on Container Atlas</a>.</p>`, env.SITE_URL);
	}
	return page('Your session', `
<h1>Your sandbox session</h1>
<p>Account <code>${esc(lease.account_id)}</code> in Europe (London), eu-west-2. Signed in as <strong>${esc(user.login)}</strong>.</p>
${msg}
${lease.account_note === 'preparing' ? `<div class="box warn"><strong>Preparing your private lab network…</strong><p>This usually takes a few minutes. Your 60-minute session starts when setup completes.</p><p><a href="/">Check status</a></p></div><script>setTimeout(() => location.reload(), 8000)</script>` : ''}
${lease.account_note === 'preparing' ? '' : `
${countdown(lease.expires_at)}
<h2>Open the console</h2>
<div class="actions">
	<a class="btn" href="/console?to=cloudshell" target="_blank" rel="noopener">CloudShell</a>
	<a class="btn secondary" href="/console?to=ecs" target="_blank" rel="noopener">ECS console</a>
	<a class="btn secondary" href="/console?to=ecr" target="_blank" rel="noopener">ECR console</a>
	<a class="btn secondary" href="/console?to=lambda" target="_blank" rel="noopener">Lambda console</a>
</div>
<p class="muted">Each link signs you in again, so open it from here if the console asks you to sign in.</p>
<h2>Use the AWS CLI on your own machine</h2>
<p><a href="/credentials">Show temporary credentials</a> for Session Manager port forwarding and other commands from your laptop. They stop working when the session ends.</p>
<h2>Public load balancer access</h2>
<p>A load balancer that uses the <code>atlas-alb-public</code> security group answers only <strong>${esc(lease.client_ip ?? 'no address yet')}</strong>.</p>
<form method="post" action="/refresh-ip"><button type="submit" class="secondary">Use my current address (${esc(clientIp(req))})</button></form>
<h2>What's in the account</h2>
<ul>
	<li>VPC <code>atlas-sandbox</code> with subnets <code>atlas-sandbox-a</code> and <code>atlas-sandbox-b</code>.</li>
	<li>Security groups: <code>atlas-tasks</code> for tasks and functions, <code>atlas-alb-internal</code> and <code>atlas-alb-public</code> for load balancers, <code>atlas-cloudshell</code> for CloudShell in the VPC.</li>
	<li>Roles to pass: <code>atlas-ecs-task-execution-eu-west-2</code>, <code>atlas-ecs-task-eu-west-2</code> (allows ECS Exec), <code>atlas-lambda-eu-west-2</code>.</li>
</ul>
<h2>Finished early?</h2>
<form method="post" action="/end"><button type="submit" class="secondary">End the session and delete everything</button></form>`}`, env.SITE_URL);
}

const DESTINATIONS: Record<string, (r: string) => string> = {
	cloudshell: (r) => `https://${r}.console.aws.amazon.com/cloudshell/home?region=${r}`,
	ecs: (r) => `https://${r}.console.aws.amazon.com/ecs/v2/clusters?region=${r}`,
	ecr: (r) => `https://${r}.console.aws.amazon.com/ecr/repositories?region=${r}`,
	lambda: (r) => `https://${r}.console.aws.amazon.com/lambda/home?region=${r}#/functions`,
};

// --- Routes --------------------------------------------------------------------------------------

async function route(req: Request, env: Env): Promise<Response> {
	const url = new URL(req.url);
	const post = req.method === 'POST';
	// Forms post only from this origin. Cookies are SameSite=Lax as well.
	if (post && url.pathname !== '/internal/cleanup-result' && req.headers.get('origin') !== url.origin) {
		return new Response('Forbidden', { status: 403 });
	}

	switch (`${req.method} ${url.pathname}`) {
		case 'GET /':
			return home(req, env);

		// Direct links to the start endpoint should show the entry page. Starting a
		// session still requires the signed-in POST from the form on that page.
		case 'GET /start':
			return redirect('/');

		case 'GET /login': {
			const state = crypto.randomUUID();
			const q = new URLSearchParams({ client_id: env.GITHUB_CLIENT_ID, redirect_uri: `${url.origin}/callback`, state, allow_signup: 'false' });
			return redirect(`https://github.com/login/oauth/authorize?${q}`, { 'set-cookie': cookie(STATE_COOKIE, state, 600) });
		}

		case 'GET /callback': {
			const state = readCookie(req.headers.get('cookie'), STATE_COOKIE);
			if (!state || state !== url.searchParams.get('state')) return home(req, env, 'Sign-in expired. Please try again.');
			const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
				method: 'POST',
				headers: { accept: 'application/json', 'content-type': 'application/json' },
				body: JSON.stringify({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, code: url.searchParams.get('code') }),
			});
			const token = ((await tokenRes.json()) as { access_token?: string }).access_token;
			if (!token) return home(req, env, "GitHub sign-in didn't complete. Please try again.");
			const ghRes = await fetch('https://api.github.com/user', {
				headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'user-agent': 'container-atlas-sandbox' },
			});
			const gh = (await ghRes.json()) as { id?: number; login?: string; created_at?: string };
			if (!gh.id || !gh.login || !gh.created_at) return home(req, env, "Couldn't read your GitHub profile. Please try again.");
			const value = await sign({ id: gh.id, login: gh.login, created_at: gh.created_at }, env.SESSION_SECRET, 12 * 3600);
			const headers = new Headers({ location: '/' });
			headers.append('set-cookie', cookie(SESSION_COOKIE, value, 12 * 3600));
			headers.append('set-cookie', cookie(STATE_COOKIE, '', 0));
			return new Response(null, { status: 303, headers });
		}

		case 'GET /logout':
			return redirect('/', { 'set-cookie': cookie(SESSION_COOKIE, '', 0) });

		case 'POST /start': {
			const user = await verify<User & { created_at: string }>(readCookie(req.headers.get('cookie'), SESSION_COOKIE), env.SESSION_SECRET);
			if (!user) return redirect('/');
			const now = Date.now();
			const recent = await env.DB.prepare("SELECT started_at, ended_at FROM leases WHERE github_id = ?1 AND started_at > ?2 AND (end_reason IS NULL OR end_reason NOT IN ('error', 'provision-failed'))")
				.bind(user.id, now - 30 * DAY).all<{ started_at: number; ended_at: number | null }>();
			const today = await env.DB.prepare("SELECT COUNT(*) AS n FROM leases WHERE started_at > ?1 AND (end_reason IS NULL OR end_reason NOT IN ('error', 'provision-failed'))")
				.bind(now - DAY).first<{ n: number }>();
			const budget = await readBudget(broker(env), env.MANAGEMENT_ACCOUNT_ID, env.BUDGET_NAME).catch(() => null);
			const verdict = eligibility({
				now,
				githubCreatedAt: user.created_at,
				login: user.login,
				testers: (env.BETA_TESTERS ?? '').split(',').map((t) => t.trim().toLowerCase()).filter(Boolean),
				recent: recent.results,
				sessionsToday: today?.n ?? 0,
				dailyCap: Number(env.DAILY_SESSION_CAP) || 2,
				budget,
			});
			if (!verdict.ok) return home(req, env, verdict.reason);

			const leaseId = crypto.randomUUID();
			const account = await env.DB.prepare(
				"UPDATE accounts SET status = 'leased', lease_id = ?1, note = 'preparing', updated_at = ?2 WHERE id = (SELECT id FROM accounts WHERE status = 'available' ORDER BY updated_at LIMIT 1) RETURNING id",
			).bind(leaseId, now).first<{ id: string }>();
			if (!account) return home(req, env, 'Every sandbox account is in use right now. Please try again in a few minutes.');

			const lease: Lease = {
				id: leaseId, account_id: account.id, github_id: user.id, github_login: user.login,
				started_at: now, expires_at: now + 10 * MINUTE, ended_at: null, client_ip: null,
			};
			try {
				await env.DB.prepare('INSERT INTO leases (id, account_id, github_id, github_login, started_at, expires_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
					.bind(lease.id, lease.account_id, lease.github_id, lease.github_login, lease.started_at, lease.expires_at).run();
			} catch {
				// Another request started a session for this user first (one_active_lease). Give the account back.
				await env.DB.prepare("UPDATE accounts SET status = 'available', lease_id = NULL, note = NULL WHERE id = ?1 AND lease_id = ?2").bind(account.id, leaseId).run();
				return redirect('/');
			}
			try {
				await learnerCredentials(env, lease, now); // fail now, not on the first console click
				await allowIp(env, lease, clientIp(req));
				await invokeCleanup(broker(env), env.MANAGEMENT_REGION ?? 'eu-west-1', env.CLEANUP_FUNCTION, { mode: 'provision', account_id: lease.account_id, lease_id: lease.id });
			} catch (e) {
				console.error('start failed', lease.account_id, (e as Error).message);
				await endLease(env, lease, 'error', Date.now()).catch(() => {});
				return home(req, env, "The session couldn't be set up. It's been cancelled and doesn't count towards your limit. Please try again.");
			}
			return redirect('/');
		}

		case 'GET /console': {
			const user = await currentUser(req, env);
			const lease = user && (await activeLease(env, user.id));
			if (!lease || lease.account_note === 'preparing') return redirect('/');
			const dest = DESTINATIONS[url.searchParams.get('to') ?? ''] ?? DESTINATIONS.cloudshell;
			const creds = await learnerCredentials(env, lease);
			return redirect(await consoleUrl(creds, dest(env.SANDBOX_REGION), url.origin));
		}

		case 'GET /credentials': {
			const user = await currentUser(req, env);
			const lease = user && (await activeLease(env, user.id));
			if (!lease || lease.account_note === 'preparing') return redirect('/');
			const c = await learnerCredentials(env, lease);
			return page('CLI credentials', `
<h1>Temporary credentials</h1>
<p>Paste these into a terminal on your own machine. They work until your session ends, then stop.</p>
<pre>export AWS_ACCESS_KEY_ID=${esc(c.accessKeyId)}
export AWS_SECRET_ACCESS_KEY=${esc(c.secretAccessKey)}
export AWS_SESSION_TOKEN=${esc(c.sessionToken)}
export AWS_REGION=${esc(env.SANDBOX_REGION)}</pre>
<p>Treat them like a password: don't paste them into chats, issues or screenshots.</p>
<p><a href="/">Back to your session</a></p>`, env.SITE_URL);
		}

		case 'POST /refresh-ip': {
			const user = await currentUser(req, env);
			const lease = user && (await activeLease(env, user.id));
			if (!lease) return redirect('/');
			const ok = await allowIp(env, lease, clientIp(req)).catch(() => false);
			return ok ? redirect('/') : home(req, env, "Couldn't update the load balancer rule. Please try again.");
		}

		case 'POST /end': {
			const user = await currentUser(req, env);
			const lease = user && (await activeLease(env, user.id));
			if (lease) await endLease(env, lease, 'ended');
			return home(req, env, 'Session ended. The account is being cleaned.');
		}

		case 'POST /internal/cleanup-result': {
			const body = await req.text();
			const expected = await hmacHex(env.CALLBACK_SECRET, body);
			if (!sameHex(expected, req.headers.get('x-atlas-signature') ?? '')) return new Response('Forbidden', { status: 403 });
			const r = JSON.parse(body) as { account_id: string; lease_id: string; status: string; detail: string };
			const now = Date.now();
			if (r.status === 'leased') {
				await env.DB.batch([
					env.DB.prepare("UPDATE accounts SET note = NULL, updated_at = ?1 WHERE id = ?2 AND lease_id = ?3 AND status = 'leased' AND note = 'preparing'")
						.bind(now, r.account_id, r.lease_id),
					env.DB.prepare("UPDATE leases SET started_at = ?1, expires_at = ?2 WHERE id = ?3 AND account_id = ?4 AND ended_at IS NULL")
						.bind(now, now + LIMITS.sessionMinutes * MINUTE, r.lease_id, r.account_id),
				]);
			} else if (r.status === 'quarantined') {
				await env.DB.batch([
					env.DB.prepare("UPDATE accounts SET status = 'quarantined', note = ?1, lease_id = NULL, updated_at = ?2 WHERE id = ?3 AND lease_id = ?4 AND status IN ('leased', 'cleaning')")
						.bind(r.detail ?? '', now, r.account_id, r.lease_id),
					env.DB.prepare("UPDATE leases SET ended_at = ?1, end_reason = 'provision-failed' WHERE id = ?2 AND account_id = ?3 AND ended_at IS NULL")
						.bind(now, r.lease_id, r.account_id),
				]);
			} else if (r.status === 'available') {
				await env.DB.prepare("UPDATE accounts SET status = 'available', note = ?1, lease_id = NULL, updated_at = ?2 WHERE id = ?3 AND lease_id = ?4 AND status = 'cleaning'")
					.bind(r.detail ?? '', now, r.account_id, r.lease_id).run();
			} else return new Response('Bad status', { status: 400 });
			return new Response('ok');
		}
	}
	return new Response('Not found', { status: 404 });
}

/** Every minute: end expired sessions, and quarantine accounts whose cleanup never reported back. */
async function sweep(env: Env): Promise<void> {
	const now = Date.now();
	const expired = await env.DB.prepare('SELECT * FROM leases WHERE ended_at IS NULL AND expires_at <= ?1').bind(now).all<Lease>();
	for (const lease of expired.results) {
		try {
			await endLease(env, lease, 'expired', now);
		} catch (e) {
			console.error('end lease failed', lease.id, (e as Error).message);
		}
	}
	await env.DB.prepare("UPDATE accounts SET status = 'quarantined', note = 'Cleanup did not report back within 30 minutes', updated_at = ?1 WHERE status = 'cleaning' AND updated_at < ?2")
		.bind(now, now - 30 * MINUTE).run();
}

export default {
	async fetch(req: Request, env: Env): Promise<Response> {
		try {
			if (env.MIGRATING === 'true' && new URL(req.url).pathname !== '/internal/cleanup-result') {
				return new Response('Sandbox maintenance is in progress. Please try again shortly.', { status: 503, headers: { 'retry-after': '60', 'cache-control': 'no-store' } });
			}
			return await route(req, env);
		} catch (e) {
			console.error((e as Error).stack ?? e);
			return page('Error', '<h1>Something went wrong</h1><p>Please go back and try again.</p><p><a href="/">Back</a></p>', env.SITE_URL);
		}
	},
	async scheduled(_event: unknown, env: Env): Promise<void> {
		await sweep(env);
	},
};
