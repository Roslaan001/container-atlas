import type { APIRoute } from 'astro';
import { createClientFromEnv } from '@aws-amplifygen3/backend-client-js';
import { fromNodeProviderChain } from '@aws-sdk/credential-providers';

export const prerender = false;

const SESSION_COOKIE = 'atlas_account_session';
const STATE_COOKIE = 'atlas_github_oauth_state';
const SESSION_SECONDS = 14 * 24 * 60 * 60;
const MAX_PROGRESS_BYTES = 32_000;
const MAX_PROGRESS_ITEMS = 300;
const VALID_STATES = new Set(['learning', 'practised', 'demonstrated']);
const ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,159}$/i;

const json = (data: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(data), {
	status,
	headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store, private', 'x-content-type-options': 'nosniff', ...headers },
});

function cookieValue(request: Request, name: string) {
	for (const part of (request.headers.get('cookie') ?? '').split(';')) {
		const separator = part.indexOf('=');
		if (separator < 0) continue;
		if (part.slice(0, separator).trim() === name) {
			try { return decodeURIComponent(part.slice(separator + 1).trim()); } catch { return null; }
		}
	}
	return null;
}

function cookie(name: string, value: string, { maxAge = 0, path = '/', httpOnly = true } = {}) {
	return `${name}=${encodeURIComponent(value)}; Path=${path}; Max-Age=${maxAge}; Secure${httpOnly ? '; HttpOnly' : ''}; SameSite=Lax`;
}

const encode = (bytes: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(bytes instanceof Uint8Array ? bytes : bytes))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const decode = (value: string) => Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/').padEnd(Math.ceil(value.length / 4) * 4, '=')), (character) => character.charCodeAt(0));

async function hmacKey(secret: string) {
	if (typeof secret !== 'string' || secret.length < 32) throw new Error('SESSION_SECRET must contain at least 32 characters.');
	return crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

async function signSession(payload: object, secret: string) {
	const encoded = encode(new TextEncoder().encode(JSON.stringify(payload)));
	const signature = await crypto.subtle.sign('HMAC', await hmacKey(secret), new TextEncoder().encode(encoded));
	return `${encoded}.${encode(signature)}`;
}

async function readSession(request: Request, secret: string | undefined) {
	const token = cookieValue(request, SESSION_COOKIE);
	if (!token || !secret) return null;
	const [encoded, signature, extra] = token.split('.');
	if (!encoded || !signature || extra) return null;
	try {
		const valid = await crypto.subtle.verify('HMAC', await hmacKey(secret), decode(signature), new TextEncoder().encode(encoded));
		if (!valid) return null;
		const payload = JSON.parse(new TextDecoder().decode(decode(encoded)));
		if (typeof payload.id !== 'string' || !/^\d{1,24}$/.test(payload.id) || typeof payload.login !== 'string' || !/^[A-Za-z0-9-]{1,39}$/.test(payload.login) || !Number.isInteger(payload.exp) || payload.exp <= Math.floor(Date.now() / 1000)) return null;
		return { id: payload.id, login: payload.login };
	} catch { return null; }
}

function sameOrigin(request: Request) { return request.headers.get('origin') === new URL(request.url).origin; }

function validateProgress(value: unknown): { progress?: Record<string, string>; error?: string } {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return { error: 'Progress must be a mapping.' };
	const entries = Object.entries(value);
	if (entries.length > MAX_PROGRESS_ITEMS) return { error: `Progress is limited to ${MAX_PROGRESS_ITEMS} competencies.` };
	const progress: Record<string, string> = {};
	for (const [id, state] of entries) {
		if (!ID_PATTERN.test(id) || typeof state !== 'string' || !VALID_STATES.has(state)) return { error: 'Progress contains an invalid competency or state.' };
		progress[id] = state;
	}
	return { progress };
}

function backend() {
	return createClientFromEnv({ awsCredentialsProvider: fromNodeProviderChain() });
}

async function githubCallback(request: Request) {
	const url = new URL(request.url);
	const state = url.searchParams.get('state');
	const expectedState = cookieValue(request, STATE_COOKIE);
	const code = url.searchParams.get('code');
	const clearState = cookie(STATE_COOKIE, '', { path: '/api/auth/callback' });
	const { GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, SESSION_SECRET } = process.env;
	if (!state || !expectedState || state !== expectedState || !code || code.length > 512) return json({ error: 'GitHub sign-in could not be verified. Start again.' }, 400, { 'set-cookie': clearState });
	if (!GITHUB_CLIENT_ID || !GITHUB_CLIENT_SECRET || !SESSION_SECRET) return json({ error: 'GitHub sign-in is not configured.' }, 503, { 'set-cookie': clearState });
	try {
		const tokenResponse = await fetch('https://github.com/login/oauth/access_token', { method: 'POST', headers: { accept: 'application/json', 'content-type': 'application/json' }, body: JSON.stringify({ client_id: GITHUB_CLIENT_ID, client_secret: GITHUB_CLIENT_SECRET, code, redirect_uri: `${url.origin}/api/auth/callback`, state }), signal: AbortSignal.timeout(10_000) });
		if (!tokenResponse.ok) throw new Error('GitHub token exchange failed.');
		const tokenBody = await tokenResponse.json() as { access_token?: string; error?: string };
		if (typeof tokenBody.access_token !== 'string' || tokenBody.error) throw new Error('GitHub did not issue a sign-in token.');
		const userResponse = await fetch('https://api.github.com/user', { headers: { authorization: `Bearer ${tokenBody.access_token}`, accept: 'application/vnd.github+json', 'user-agent': 'container-atlas-progress-sync' }, signal: AbortSignal.timeout(10_000) });
		if (!userResponse.ok) throw new Error('GitHub identity lookup failed.');
		const user = await userResponse.json() as { id?: number; login?: string };
		if (!Number.isSafeInteger(user.id) || !user.id || typeof user.login !== 'string' || !/^[A-Za-z0-9-]{1,39}$/.test(user.login)) throw new Error('GitHub returned an invalid identity.');
		const payload = { id: String(user.id), login: user.login, exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS };
		const signed = await signSession(payload, SESSION_SECRET);
		const response = new Response(null, { status: 302, headers: { location: `${url.origin}/roadmap/?account=connected`, 'cache-control': 'no-store' } });
		response.headers.append('set-cookie', clearState);
		response.headers.append('set-cookie', cookie(SESSION_COOKIE, signed, { maxAge: SESSION_SECONDS }));
		return response;
	} catch { return json({ error: 'GitHub sign-in failed. Try again.' }, 502, { 'set-cookie': clearState }); }
}

export const ALL: APIRoute = async ({ request }) => {
	try {
		const url = new URL(request.url);
		const sessionSecret = process.env.SESSION_SECRET;
		if (url.pathname === '/api/auth/login' && request.method === 'GET') {
			const clientId = process.env.GITHUB_CLIENT_ID;
			if (!clientId) return json({ error: 'GitHub sign-in is not configured.' }, 503);
			const state = encode(crypto.getRandomValues(new Uint8Array(32)));
			const github = new URL('https://github.com/login/oauth/authorize');
			github.searchParams.set('client_id', clientId);
			github.searchParams.set('redirect_uri', `${url.origin}/api/auth/callback`);
			github.searchParams.set('state', state);
			return new Response(null, { status: 302, headers: { location: github.toString(), 'set-cookie': cookie(STATE_COOKIE, state, { maxAge: 600, path: '/api/auth/callback' }), 'cache-control': 'no-store' } });
		}
		if (url.pathname === '/api/auth/callback' && request.method === 'GET') return githubCallback(request);
		if (url.pathname === '/api/auth/status' && request.method === 'GET') return json({ available: Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET && sessionSecret && process.env.AMPLIFY_BACKEND_URL) });
		if (url.pathname === '/api/auth/session' && request.method === 'GET') {
			const session = await readSession(request, sessionSecret);
			return json(session ? { authenticated: true, id: session.id, login: session.login } : { authenticated: false });
		}
		if (url.pathname === '/api/auth/logout' && request.method === 'POST') {
			if (!sameOrigin(request)) return json({ error: 'Request origin is not allowed.' }, 403);
			return json({ ok: true }, 200, { 'set-cookie': cookie(SESSION_COOKIE, '') });
		}
		if (url.pathname !== '/api/progress') return json({ error: 'Not found.' }, 404);
		const session = await readSession(request, sessionSecret);
		if (!session) return json({ error: 'Sign in to sync progress.' }, 401);
		if (!process.env.AMPLIFY_BACKEND_URL) return json({ error: 'Progress sync storage is not configured.' }, 503);
		const db = backend();
		if (request.method === 'GET') {
			const { data, error } = await db.from('learner_progress').select('progress_json,revision').eq('github_user_id', session.id).maybeSingle();
			if (error) throw error;
			if (!data) return json({ progress: {}, revision: 0 });
			const checked = validateProgress(data.progress_json);
			if (checked.error) return json({ error: 'Stored progress needs repair before it can be synced.' }, 500);
			return json({ progress: checked.progress, revision: data.revision });
		}
		if (request.method === 'PUT') {
			if (!sameOrigin(request)) return json({ error: 'Request origin is not allowed.' }, 403);
			if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return json({ error: 'Send JSON progress.' }, 415);
			if (Number(request.headers.get('content-length') ?? 0) > MAX_PROGRESS_BYTES) return json({ error: 'Progress payload is too large.' }, 413);
			const bodyText = await request.text();
			if (new TextEncoder().encode(bodyText).length > MAX_PROGRESS_BYTES) return json({ error: 'Progress payload is too large.' }, 413);
			let body: { expectedRevision?: number; progress?: unknown };
			try { body = JSON.parse(bodyText); } catch { return json({ error: 'Progress body is not valid JSON.' }, 400); }
			if (!Number.isInteger(body?.expectedRevision) || (body.expectedRevision as number) < 0) return json({ error: 'An account revision is required.' }, 400);
			const checked = validateProgress(body.progress);
			if (checked.error) return json({ error: checked.error }, 400);
			const expectedRevision = body.expectedRevision as number;
			const updatedAt = new Date().toISOString();
			if (expectedRevision === 0) {
				const { error } = await db.from('learner_progress').insert({ github_user_id: session.id, progress_json: checked.progress, revision: 1, updated_at: updatedAt });
				if (error) return json({ error: 'Progress changed on another device or could not be saved. Sync again.' }, 409);
				return json({ revision: 1, updatedAt });
			}
			const { data, error } = await db.from('learner_progress').update({ progress_json: checked.progress, revision: expectedRevision + 1, updated_at: updatedAt }).eq('github_user_id', session.id).eq('revision', expectedRevision).select('revision');
			if (error || !data?.length) return json({ error: 'Progress changed on another device. Sync again to merge it.' }, 409);
			return json({ revision: expectedRevision + 1, updatedAt });
		}
		if (request.method === 'DELETE') {
			if (!sameOrigin(request)) return json({ error: 'Request origin is not allowed.' }, 403);
			const { error } = await db.from('learner_progress').delete().eq('github_user_id', session.id);
			if (error) throw error;
			return json({ ok: true });
		}
		return json({ error: 'Method not allowed.' }, 405, { allow: 'GET, PUT, DELETE' });
	} catch {
		return json({ error: 'The account service could not complete this request.' }, 500);
	}
};
