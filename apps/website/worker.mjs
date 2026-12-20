const SESSION_COOKIE = 'atlas_account_session';
const STATE_COOKIE = 'atlas_github_oauth_state';
const SESSION_SECONDS = 14 * 24 * 60 * 60;
const MAX_PROGRESS_BYTES = 32_000;
const MAX_PROGRESS_ITEMS = 300;
const VALID_STATES = new Set(['learning', 'practised', 'demonstrated']);
const ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,159}$/i;

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
	status,
	headers: {
		'content-type': 'application/json; charset=utf-8',
		'cache-control': 'no-store, private',
		'x-content-type-options': 'nosniff',
		...headers,
	},
});

function cookieValue(request, name) {
	for (const part of (request.headers.get('cookie') ?? '').split(';')) {
		const separator = part.indexOf('=');
		if (separator < 0) continue;
		if (part.slice(0, separator).trim() === name) {
			try { return decodeURIComponent(part.slice(separator + 1).trim()); } catch { return null; }
		}
	}
	return null;
}

function cookie(name, value, { maxAge = 0, path = '/', httpOnly = true } = {}) {
	return `${name}=${encodeURIComponent(value)}; Path=${path}; Max-Age=${maxAge}; Secure${httpOnly ? '; HttpOnly' : ''}; SameSite=Lax`;
}

const encode = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const decode = (value) => Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/').padEnd(Math.ceil(value.length / 4) * 4, '=')), (character) => character.charCodeAt(0));

async function hmacKey(secret) {
	if (typeof secret !== 'string' || secret.length < 32) throw new Error('SESSION_SECRET must contain at least 32 characters.');
	return crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function signSession(payload, secret) {
	const encoded = encode(new TextEncoder().encode(JSON.stringify(payload)));
	const signature = await crypto.subtle.sign('HMAC', await hmacKey(secret), new TextEncoder().encode(encoded));
	return `${encoded}.${encode(signature)}`;
}

async function readSession(request, secret, now = Date.now()) {
	const token = cookieValue(request, SESSION_COOKIE);
	if (!token) return null;
	const [encoded, signature, extra] = token.split('.');
	if (!encoded || !signature || extra) return null;
	try {
		const valid = await crypto.subtle.verify('HMAC', await hmacKey(secret), decode(signature), new TextEncoder().encode(encoded));
		if (!valid) return null;
		const payload = JSON.parse(new TextDecoder().decode(decode(encoded)));
		if (typeof payload.id !== 'string' || !/^\d{1,24}$/.test(payload.id) ||
			typeof payload.login !== 'string' || !/^[A-Za-z0-9-]{1,39}$/.test(payload.login) ||
			!Number.isInteger(payload.exp) || payload.exp <= Math.floor(now / 1000)) return null;
		return { id: payload.id, login: payload.login };
	} catch {
		return null;
	}
}

function sameOrigin(request) {
	return request.headers.get('origin') === new URL(request.url).origin;
}

export function validateProgress(value) {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return { error: 'Progress must be a mapping.' };
	const entries = Object.entries(value);
	if (entries.length > MAX_PROGRESS_ITEMS) return { error: `Progress is limited to ${MAX_PROGRESS_ITEMS} competencies.` };
	const progress = {};
	for (const [id, state] of entries) {
		if (!ID_PATTERN.test(id) || !VALID_STATES.has(state)) return { error: 'Progress contains an invalid competency or state.' };
		progress[id] = state;
	}
	return { progress };
}

async function githubCallback(request, env, fetchImpl) {
	const url = new URL(request.url);
	const state = url.searchParams.get('state');
	const expectedState = cookieValue(request, STATE_COOKIE);
	const code = url.searchParams.get('code');
	const clearState = cookie(STATE_COOKIE, '', { path: '/api/auth/callback' });
	if (!state || !expectedState || state !== expectedState || !code || code.length > 512) {
		return json({ error: 'GitHub sign-in could not be verified. Start again.' }, 400, { 'set-cookie': clearState });
	}
	if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET || !env.SESSION_SECRET) {
		return json({ error: 'GitHub sign-in is not configured.' }, 503, { 'set-cookie': clearState });
	}
	try {
		const tokenResponse = await fetchImpl('https://github.com/login/oauth/access_token', {
			method: 'POST',
			headers: { accept: 'application/json', 'content-type': 'application/json' },
			body: JSON.stringify({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, code, redirect_uri: `${url.origin}/api/auth/callback`, state }),
			signal: AbortSignal.timeout(10_000),
		});
		if (!tokenResponse.ok) throw new Error('GitHub token exchange failed.');
		const tokenBody = await tokenResponse.json();
		if (typeof tokenBody.access_token !== 'string' || tokenBody.error) throw new Error('GitHub did not issue a sign-in token.');
		const userResponse = await fetchImpl('https://api.github.com/user', {
			headers: { authorization: `Bearer ${tokenBody.access_token}`, accept: 'application/vnd.github+json', 'user-agent': 'container-atlas-progress-sync' },
			signal: AbortSignal.timeout(10_000),
		});
		if (!userResponse.ok) throw new Error('GitHub identity lookup failed.');
		const user = await userResponse.json();
		if (!Number.isSafeInteger(user.id) || user.id < 1 || typeof user.login !== 'string' || !/^[A-Za-z0-9-]{1,39}$/.test(user.login)) {
			throw new Error('GitHub returned an invalid identity.');
		}
		const payload = { id: String(user.id), login: user.login, exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS };
		const signed = await signSession(payload, env.SESSION_SECRET);
		const response = new Response(null, { status: 302, headers: { location: `${url.origin}/roadmap/?account=connected`, 'cache-control': 'no-store' } });
		response.headers.append('set-cookie', clearState);
		response.headers.append('set-cookie', cookie(SESSION_COOKIE, signed, { maxAge: SESSION_SECONDS }));
		return response;
	} catch {
		return json({ error: 'GitHub sign-in failed. Try again.' }, 502, { 'set-cookie': clearState });
	}
}

async function api(request, env, fetchImpl, now) {
	const url = new URL(request.url);
	if (url.pathname === '/api/auth/login' && request.method === 'GET') {
		if (!env.GITHUB_CLIENT_ID) return json({ error: 'GitHub sign-in is not configured.' }, 503);
		const bytes = crypto.getRandomValues(new Uint8Array(32));
		const state = encode(bytes);
		const github = new URL('https://github.com/login/oauth/authorize');
		github.searchParams.set('client_id', env.GITHUB_CLIENT_ID);
		github.searchParams.set('redirect_uri', `${url.origin}/api/auth/callback`);
		github.searchParams.set('state', state);
		return new Response(null, { status: 302, headers: {
			location: github.toString(),
			'set-cookie': cookie(STATE_COOKIE, state, { maxAge: 600, path: '/api/auth/callback' }),
			'cache-control': 'no-store',
		} });
	}
	if (url.pathname === '/api/auth/callback' && request.method === 'GET') return githubCallback(request, env, fetchImpl);
	if (url.pathname === '/api/auth/status' && request.method === 'GET') {
		return json({ available: Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET && env.SESSION_SECRET && env.DB) });
	}
	if (url.pathname === '/api/auth/session' && request.method === 'GET') {
		const session = await readSession(request, env.SESSION_SECRET, now);
		return json(session ? { authenticated: true, id: session.id, login: session.login } : { authenticated: false });
	}
	if (url.pathname === '/api/auth/logout' && request.method === 'POST') {
		if (!sameOrigin(request)) return json({ error: 'Request origin is not allowed.' }, 403);
		return json({ ok: true }, 200, { 'set-cookie': cookie(SESSION_COOKIE, '') });
	}
	if (url.pathname === '/api/progress') {
		const session = await readSession(request, env.SESSION_SECRET, now);
		if (!session) return json({ error: 'Sign in to sync progress.' }, 401);
		if (!env.DB) return json({ error: 'Progress sync storage is not configured.' }, 503);
		if (request.method === 'GET') {
			const row = await env.DB.prepare('SELECT progress_json, revision FROM learner_progress WHERE github_user_id = ?1').bind(session.id).first();
			if (!row) return json({ progress: {}, revision: 0 });
			try {
				const parsed = JSON.parse(row.progress_json);
				const checked = validateProgress(parsed);
				if (checked.error) return json({ error: 'Stored progress needs repair before it can be synced.' }, 500);
				return json({ progress: checked.progress, revision: row.revision });
			} catch {
				return json({ error: 'Stored progress could not be read.' }, 500);
			}
		}
		if (request.method === 'PUT') {
			if (!sameOrigin(request)) return json({ error: 'Request origin is not allowed.' }, 403);
			if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return json({ error: 'Send JSON progress.' }, 415);
			const length = Number(request.headers.get('content-length') ?? 0);
			if (length > MAX_PROGRESS_BYTES) return json({ error: 'Progress payload is too large.' }, 413);
			const bodyText = await request.text();
			if (new TextEncoder().encode(bodyText).length > MAX_PROGRESS_BYTES) return json({ error: 'Progress payload is too large.' }, 413);
			let body;
			try { body = JSON.parse(bodyText); } catch { return json({ error: 'Progress body is not valid JSON.' }, 400); }
			if (!Number.isInteger(body?.expectedRevision) || body.expectedRevision < 0) return json({ error: 'An account revision is required.' }, 400);
			const checked = validateProgress(body.progress);
			if (checked.error) return json({ error: checked.error }, 400);
			const updatedAt = new Date(now).toISOString();
			try {
				if (body.expectedRevision === 0) {
					await env.DB.prepare('INSERT INTO learner_progress (github_user_id, progress_json, revision, updated_at) VALUES (?1, ?2, 1, ?3)')
						.bind(session.id, JSON.stringify(checked.progress), updatedAt).run();
					return json({ revision: 1, updatedAt });
				}
				const result = await env.DB.prepare('UPDATE learner_progress SET progress_json = ?1, revision = revision + 1, updated_at = ?2 WHERE github_user_id = ?3 AND revision = ?4')
					.bind(JSON.stringify(checked.progress), updatedAt, session.id, body.expectedRevision).run();
				if (result.meta?.changes !== 1) return json({ error: 'Progress changed on another device. Sync again to merge it.' }, 409);
				return json({ revision: body.expectedRevision + 1, updatedAt });
			} catch {
				return json({ error: 'Progress changed on another device or could not be saved. Sync again.' }, 409);
			}
		}
		if (request.method === 'DELETE') {
			if (!sameOrigin(request)) return json({ error: 'Request origin is not allowed.' }, 403);
			await env.DB.prepare('DELETE FROM learner_progress WHERE github_user_id = ?1').bind(session.id).run();
			return json({ ok: true });
		}
		return json({ error: 'Method not allowed.' }, 405, { allow: 'GET, PUT, DELETE' });
	}
	return json({ error: 'Not found.' }, 404);
}

export async function handleRequest(request, env, fetchImpl = fetch, now = Date.now()) {
	const url = new URL(request.url);
	if (url.pathname.startsWith('/api/')) {
		try { return await api(request, env, fetchImpl, now); }
		catch { return json({ error: 'The account service could not complete this request.' }, 500); }
	}
	return env.ASSETS.fetch(request);
}

export default { fetch: handleRequest };
