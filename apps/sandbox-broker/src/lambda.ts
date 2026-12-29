import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import { cookie, readCookie, sign, verify } from './cookie.ts';
import { assumeRole, activeLease, expiredLeases, finishLease, invokeCleanup, readBudget, recentSessions, reserveLease, sessionsToday, setLearnerIp, setLeaseIp, quarantineStaleAccounts, type Credentials, type Lease } from './aws-native.ts';
import { countdown, esc, page, RULES } from './html.ts';
import { credentialSeconds, eligibility, ipRule, LIMITS, roleSessionName } from './rules.ts';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const SESSION_COOKIE = 'atlas_session';
const STATE_COOKIE = 'atlas_oauth';

const env = process.env;
const region = env.SANDBOX_REGION ?? 'eu-west-2';
const managementRegion = env.MANAGEMENT_REGION ?? 'eu-west-1';
const redirect = (to: string, headers: Record<string, string> = {}) => new Response(null, { status: 303, headers: { location: to, ...headers } });

interface User { id: number; login: string; created_at: string }

function config(name: string) {
	const value = env[name];
	if (!value) throw new Error(`Missing ${name}`);
	return value;
}

async function currentUser(req: Request): Promise<User | null> {
	return verify<User>(readCookie(req.headers.get('cookie'), SESSION_COOKIE), config('SESSION_SECRET'));
}

function learnerRole(accountId: string) { return `arn:aws:iam::${accountId}:role/AtlasLearner-eu-west-2`; }
function brokerRole(accountId: string) { return `arn:aws:iam::${accountId}:role/AtlasBroker-eu-west-2`; }
const learnerCredentials = (lease: Lease, now = Date.now()) => assumeRole(undefined, region, { roleArn: learnerRole(lease.account_id), sessionName: roleSessionName(lease.github_login), seconds: credentialSeconds(now, lease.expires_at), sourceIdentity: `github-${lease.github_id}` });

async function allowIp(lease: Lease, ip: string) {
	const next = ipRule(ip);
	if (!next) return false;
	const previous = lease.client_ip ? ipRule(lease.client_ip) : null;
	const creds = await assumeRole(undefined, region, { roleArn: brokerRole(lease.account_id), sessionName: 'atlas-broker', seconds: 900 });
	await setLearnerIp(creds, region, next, previous);
	await setLeaseIp(lease.id, ip);
	return true;
}

async function endLease(lease: Lease, reason: string, now = Date.now()) {
	await finishLease(lease, reason, now);
	await invokeCleanup(undefined, managementRegion, config('CLEANUP_FUNCTION'), { mode: 'clean', account_id: lease.account_id, lease_id: lease.id });
}

async function home(req: Request, notice = '', sourceIp = '') {
	const user = await currentUser(req);
	const msg = notice ? `<div class="box warn">${esc(notice)}</div>` : '';
	const siteUrl = config('SITE_URL');
	if (!user) return page('Sandbox', `<h1>Hands-on AWS, nothing to set up</h1>
<p>Get a real AWS account for an hour to work through the Container Atlas sandbox labs for Amazon ECS and AWS Lambda. It's free and needs no AWS account or card. Sign in with GitHub so we can enforce the limits below.</p>
${msg}${RULES}<p><a class="btn" href="/login">Sign in with GitHub</a></p>
<p class="muted">We store your GitHub user ID and login, your session times, and the IP address you allow through the load balancer. Nothing else. Sessions are logged in AWS CloudTrail under your GitHub user ID.</p>`, siteUrl);
	const lease = await activeLease(user.id);
	if (!lease) return page('Sandbox', `<h1>Start a sandbox session</h1>
<p>Signed in as <strong>${esc(user.login)}</strong>. <a href="/logout">Sign out</a></p>${msg}${RULES}
<form method="post" action="/start"><button type="submit">Start a 60-minute session</button></form>
<p class="muted">Then follow a lab: <a href="${esc(siteUrl)}/sandbox/">the sandbox labs on Container Atlas</a>.</p>`, siteUrl);
	return page('Your session', `<h1>Your sandbox session</h1>
<p>Account <code>${esc(lease.account_id)}</code> in Europe (London), eu-west-2. Signed in as <strong>${esc(user.login)}</strong>.</p>${msg}
${lease.account_note === 'preparing' ? `<div class="box warn"><strong>Preparing your private lab network…</strong><p>This usually takes a few minutes. Your 60-minute session starts when setup completes.</p><p><a href="/">Check status</a></p></div><script>setTimeout(() => location.reload(), 8000)</script>` : ''}
${lease.account_note === 'preparing' ? '' : `${countdown(lease.expires_at)}
<h2>Open the console</h2><div class="actions"><a class="btn" href="/console?to=cloudshell" target="_blank" rel="noopener">CloudShell</a><a class="btn secondary" href="/console?to=ecs" target="_blank" rel="noopener">ECS console</a><a class="btn secondary" href="/console?to=lambda" target="_blank" rel="noopener">Lambda console</a></div>
<p class="muted">Each link signs you in again, so open it from here if the console asks you to sign in.</p>
<h2>Use the AWS CLI on your own machine</h2><p><a href="/credentials">Show temporary credentials</a> for Session Manager port forwarding and other commands from your laptop. They stop working when the session ends.</p>
<h2>Public load balancer access</h2><p>A load balancer that uses the <code>atlas-alb-public</code> security group answers only <strong>${esc(lease.client_ip ?? 'no address yet')}</strong>.</p><form method="post" action="/refresh-ip"><button type="submit" class="secondary">Use my current address (${esc(sourceIp)})</button></form>
<h2>What's in the account</h2><ul><li>VPC <code>atlas-sandbox</code> with subnets <code>atlas-sandbox-a</code> and <code>atlas-sandbox-b</code>.</li><li>Security groups: <code>atlas-tasks</code>, <code>atlas-alb-internal</code>, <code>atlas-alb-public</code>, and <code>atlas-cloudshell</code>.</li><li>Roles to pass: <code>atlas-ecs-task-execution-eu-west-2</code>, <code>atlas-ecs-task-eu-west-2</code> (allows ECS Exec), <code>atlas-lambda-eu-west-2</code>.</li></ul>
<h2>Finished early?</h2><form method="post" action="/end"><button type="submit" class="secondary">End the session and delete everything</button></form>`}`, siteUrl);
}

const destinations: Record<string, (r: string) => string> = {
	cloudshell: (r) => `https://${r}.console.aws.amazon.com/cloudshell/home?region=${r}`,
	ecs: (r) => `https://${r}.console.aws.amazon.com/ecs/v2/clusters?region=${r}`,
	lambda: (r) => `https://${r}.console.aws.amazon.com/lambda/home?region=${r}#/functions`,
};

async function route(req: Request, sourceIp = '') {
	const url = new URL(req.url);
	const post = req.method === 'POST';
	const origin = req.headers.get('origin');
	const sameOrigin = origin === url.origin || (origin === 'null'
		&& req.headers.get('sec-fetch-site') === 'same-origin'
		&& req.headers.get('sec-fetch-mode') === 'navigate'
		&& req.headers.get('sec-fetch-dest') === 'document');
	if (post && url.pathname !== '/internal/cleanup-result' && !sameOrigin) return new Response('Forbidden', { status: 403 });
	switch (`${req.method} ${url.pathname}`) {
		case 'GET /health': return new Response('ok', { headers: { 'cache-control': 'no-store' } });
		case 'GET /': return home(req, '', sourceIp);
		// A direct GET to the shared start link should show the sign-in page. The
		// lease is created only by the authenticated form's POST /start.
		case 'GET /start': return redirect('/');
		case 'GET /login': {
			const state = crypto.randomUUID();
			const q = new URLSearchParams({ client_id: config('GITHUB_CLIENT_ID'), redirect_uri: `${url.origin}/callback`, state, allow_signup: 'false' });
			return redirect(`https://github.com/login/oauth/authorize?${q}`, { 'set-cookie': cookie(STATE_COOKIE, state, 600) });
		}
		case 'GET /callback': {
			const state = readCookie(req.headers.get('cookie'), STATE_COOKIE);
			if (!state || state !== url.searchParams.get('state')) return home(req, 'Sign-in expired. Please try again.', sourceIp);
			const tokenRes = await fetch('https://github.com/login/oauth/access_token', { method: 'POST', headers: { accept: 'application/json', 'content-type': 'application/json' }, body: JSON.stringify({ client_id: config('GITHUB_CLIENT_ID'), client_secret: config('GITHUB_CLIENT_SECRET'), code: url.searchParams.get('code') }), signal: AbortSignal.timeout(10_000) });
			const token = ((await tokenRes.json()) as { access_token?: string }).access_token;
			if (!token) return home(req, "GitHub sign-in didn't complete. Please try again.", sourceIp);
			const ghRes = await fetch('https://api.github.com/user', { headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'user-agent': 'container-atlas-sandbox' }, signal: AbortSignal.timeout(10_000) });
			const gh = await ghRes.json() as { id?: number; login?: string; created_at?: string };
			if (!gh.id || !gh.login || !gh.created_at) return home(req, "Couldn't read your GitHub profile. Please try again.", sourceIp);
			const value = await sign({ id: gh.id, login: gh.login, created_at: gh.created_at }, config('SESSION_SECRET'), 12 * 3600);
			const headers = new Headers({ location: '/', 'cache-control': 'no-store' });
			headers.append('set-cookie', cookie(SESSION_COOKIE, value, 12 * 3600));
			headers.append('set-cookie', cookie(STATE_COOKIE, '', 0));
			return new Response(null, { status: 303, headers });
		}
		case 'GET /logout': return redirect('/', { 'set-cookie': cookie(SESSION_COOKIE, '', 0) });
		case 'POST /start': {
			const user = await verify<User>(readCookie(req.headers.get('cookie'), SESSION_COOKIE), config('SESSION_SECRET'));
			if (!user) return redirect('/');
			const now = Date.now();
			const [recent, today] = await Promise.all([recentSessions(user.id, now - 30 * DAY), sessionsToday(now)]);
			const budget = await readBudget(config('MANAGEMENT_ACCOUNT_ID'), config('BUDGET_NAME')).catch(() => null);
			const verdict = eligibility({ now, githubCreatedAt: user.created_at, login: user.login, testers: (env.BETA_TESTERS ?? '').split(',').map((t) => t.trim().toLowerCase()).filter(Boolean), recent, sessionsToday: today, dailyCap: Number(env.DAILY_SESSION_CAP) || 2, budget });
			if (!verdict.ok) return home(req, verdict.reason, sourceIp);
			const lease: Lease = { id: crypto.randomUUID(), account_id: '', github_id: user.id, github_login: user.login, started_at: now, expires_at: now + 10 * MINUTE, ended_at: null, client_ip: null };
			if (!await reserveLease(lease)) return home(req, 'Every sandbox account is in use right now. Please try again in a few minutes.', sourceIp);
			try {
				await learnerCredentials(lease, now);
				await allowIp(lease, sourceIp);
				await invokeCleanup(undefined, managementRegion, config('CLEANUP_FUNCTION'), { mode: 'provision', account_id: lease.account_id, lease_id: lease.id });
			} catch (error) {
				console.error('start failed', lease.account_id, (error as Error).message);
				await endLease(lease, 'error').catch(() => {});
				return home(req, "The session couldn't be set up. It's been cancelled and doesn't count towards your limit. Please try again.", sourceIp);
			}
			return redirect('/');
		}
		case 'GET /console': {
			const user = await currentUser(req);
			const lease = user && await activeLease(user.id);
			if (!lease || lease.account_note === 'preparing') return redirect('/');
			const dest = destinations[url.searchParams.get('to') ?? ''] ?? destinations.cloudshell;
			const creds = await learnerCredentials(lease);
			const session = JSON.stringify({ sessionId: creds.accessKeyId, sessionKey: creds.secretAccessKey, sessionToken: creds.sessionToken });
			const response = await fetch(`https://signin.aws.amazon.com/federation?Action=getSigninToken&Session=${encodeURIComponent(session)}`);
			if (!response.ok) throw new Error(`getSigninToken: HTTP ${response.status}`);
			const { SigninToken } = await response.json() as { SigninToken: string };
			const q = new URLSearchParams({ Action: 'login', Issuer: url.origin, Destination: dest(region), SigninToken });
			return redirect(`https://signin.aws.amazon.com/federation?${q}`);
		}
		case 'GET /credentials': {
			const user = await currentUser(req);
			const lease = user && await activeLease(user.id);
			if (!lease || lease.account_note === 'preparing') return redirect('/');
			const c = await learnerCredentials(lease);
			return page('CLI credentials', `<h1>Temporary credentials</h1><p>Paste these into a terminal on your own machine. They work until your session ends, then stop.</p>
<pre>export AWS_ACCESS_KEY_ID=${esc(c.accessKeyId)}
export AWS_SECRET_ACCESS_KEY=${esc(c.secretAccessKey)}
export AWS_SESSION_TOKEN=${esc(c.sessionToken)}
export AWS_REGION=${esc(region)}</pre><p>Treat them like a password: don't paste them into chats, issues or screenshots.</p><p><a href="/">Back to your session</a></p>`, config('SITE_URL'));
		}
		case 'POST /refresh-ip': {
			const user = await currentUser(req);
			const lease = user && await activeLease(user.id);
			if (!lease) return redirect('/');
			const ok = await allowIp(lease, sourceIp).catch(() => false);
			return ok ? redirect('/') : home(req, "Couldn't update the load balancer rule. Please try again.", sourceIp);
		}
		case 'POST /end': {
			const user = await currentUser(req);
			const lease = user && await activeLease(user.id);
			if (lease) await endLease(lease, 'ended');
			return home(req, 'Session ended. The account is being cleaned.', sourceIp);
		}
	}
	return new Response('Not found', { status: 404 });
}

async function sweep() {
	const now = Date.now();
	for (const lease of await expiredLeases(now)) {
		try { await endLease(lease, 'expired', now); }
		catch (error) { console.error('end lease failed', lease.id, (error as Error).message); }
	}
	await quarantineStaleAccounts(now);
}

export async function handler(event: APIGatewayProxyEventV2 | { mode?: string }) {
	try {
		if ('mode' in event && event.mode === 'sweep') { await sweep(); return { ok: true }; }
		const http = event as APIGatewayProxyEventV2;
		const headers = new Headers();
		for (const [key, value] of Object.entries(http.headers ?? {})) if (value) headers.set(key, value);
		const host = headers.get('host') ?? env.BROKER_HOST ?? '';
		const url = `https://${host}${http.rawPath ?? '/'}${http.rawQueryString ? `?${http.rawQueryString}` : ''}`;
		if (http.cookies?.length) headers.set('cookie', http.cookies.join('; '));
		const method = http.requestContext?.http?.method ?? 'GET';
		const req = new Request(url, { method, headers, ...(http.body ? { body: http.isBase64Encoded ? Buffer.from(http.body, 'base64') : http.body } : {}) });
		const response = await route(req, http.requestContext?.http?.sourceIp ?? '');
		const responseHeaders: Record<string, string> = {};
		response.headers.forEach((value, key) => { if (key.toLowerCase() !== 'set-cookie') responseHeaders[key] = value; });
		const cookies = response.headers.getSetCookie();
		return { statusCode: response.status, headers: responseHeaders, ...(cookies.length ? { cookies } : {}), body: await response.text(), isBase64Encoded: false };
	} catch (error) {
		console.error((error as Error).stack ?? error);
		return { statusCode: 500, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }, body: 'Sandbox broker error.' };
	}
}
