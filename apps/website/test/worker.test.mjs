import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { handleRequest, signSession, validateProgress } from '../worker.mjs';

class MemoryD1 {
	rows = new Map();
	prepare(sql) {
		let params = [];
		return {
			bind: (...values) => { params = values; return this.prepareBound(sql, () => params); },
		};
	}
	prepareBound(sql, args) {
		return {
			first: async () => this.rows.get(args()[0]) ?? null,
			run: async () => {
				const values = args();
				if (sql.startsWith('INSERT')) {
					if (this.rows.has(values[0])) throw new Error('duplicate');
					this.rows.set(values[0], { progress_json: values[1], revision: 1, updated_at: values[2] });
					return { meta: { changes: 1 } };
				}
				if (sql.startsWith('UPDATE')) {
					const row = this.rows.get(values[2]);
					if (!row || row.revision !== values[3]) return { meta: { changes: 0 } };
					this.rows.set(values[2], { progress_json: values[0], revision: row.revision + 1, updated_at: values[1] });
					return { meta: { changes: 1 } };
				}
				if (sql.startsWith('DELETE')) return { meta: { changes: Number(this.rows.delete(values[0])) } };
				throw new Error('Unexpected query');
			},
		};
	}
}

const secret = 'a-test-session-secret-that-is-long-enough';
async function signedRequest(path, { method = 'GET', body, origin = 'https://atlas.test', id = '42', now = 1_800_000_000_000 } = {}) {
	const payload = { id, login: 'learner', exp: Math.floor(now / 1000) + 3600 };
	const session = await signSession(payload, secret);
	return new Request(`https://atlas.test${path}`, {
		method,
		headers: {
			cookie: `atlas_account_session=${encodeURIComponent(session)}`,
			...(body === undefined ? {} : { 'content-type': 'application/json', 'content-length': String(JSON.stringify(body).length) }),
			...(method !== 'GET' ? { origin } : {}),
		},
		...(body === undefined ? {} : { body: JSON.stringify(body) }),
	});
}

describe('progress API validation', () => {
	test('accepts a bounded map of known states and rejects malformed input', () => {
		assert.deepEqual(validateProgress({ 'eks.workload': 'practised' }), { progress: { 'eks.workload': 'practised' } });
		assert.ok(validateProgress([]).error);
		assert.ok(validateProgress({ '../secret': 'learning' }).error);
		assert.ok(validateProgress({ a: 'mastered' }).error);
		assert.ok(validateProgress(Object.fromEntries(Array.from({ length: 301 }, (_, i) => [`c${i}`, 'learning']))).error);
	});
	test('rejects requests without a signed session', async () => {
		const response = await handleRequest(new Request('https://atlas.test/api/progress'), { SESSION_SECRET: secret, DB: new MemoryD1() });
		assert.equal(response.status, 401);
	});
});

describe('progress API persistence', () => {
	const db = new MemoryD1();
	const env = { SESSION_SECRET: secret, DB: db };
	const now = 1_800_000_000_000;

	test('creates, reads, updates with a revision, rejects stale writes, and deletes account data', async () => {
		const get = async () => handleRequest(await signedRequest('/api/progress', { now }), env, fetch, now);
		let response = await get();
		assert.deepEqual(await response.json(), { progress: {}, revision: 0 });

		response = await handleRequest(await signedRequest('/api/progress', { method: 'PUT', body: { expectedRevision: 0, progress: { c1: 'learning' } }, now }), env, fetch, now);
		assert.equal(response.status, 200);
		assert.equal((await response.json()).revision, 1);
		response = await get();
		assert.deepEqual(await response.json(), { progress: { c1: 'learning' }, revision: 1 });

		response = await handleRequest(await signedRequest('/api/progress', { method: 'PUT', body: { expectedRevision: 1, progress: { c1: 'practised' } }, now }), env, fetch, now);
		assert.equal((await response.json()).revision, 2);
		response = await handleRequest(await signedRequest('/api/progress', { method: 'PUT', body: { expectedRevision: 1, progress: { c1: 'learning' } }, now }), env, fetch, now);
		assert.equal(response.status, 409);

		response = await handleRequest(await signedRequest('/api/progress', { method: 'DELETE', now }), env, fetch, now);
		assert.equal(response.status, 200);
		assert.deepEqual(await (await get()).json(), { progress: {}, revision: 0 });
	});
	test('rejects cross-origin writes and non-JSON payloads', async () => {
		let response = await handleRequest(await signedRequest('/api/progress', { method: 'PUT', body: { expectedRevision: 0, progress: {} }, origin: 'https://evil.test', now }), env, fetch, now);
		assert.equal(response.status, 403);
		const request = await signedRequest('/api/progress', { method: 'PUT', body: { expectedRevision: 0, progress: {} }, now });
		request.headers.set('content-type', 'text/plain');
		response = await handleRequest(request, env, fetch, now);
		assert.equal(response.status, 415);
	});
});

describe('GitHub OAuth flow', () => {
	test('requests only the public identity and validates state before using callback data', async () => {
		const env = { GITHUB_CLIENT_ID: 'client-id', GITHUB_CLIENT_SECRET: 'client-secret', SESSION_SECRET: secret };
		const start = await handleRequest(new Request('https://atlas.test/api/auth/login'), env);
		assert.equal(start.status, 302);
		const authorize = new URL(start.headers.get('location'));
		assert.equal(authorize.searchParams.has('scope'), false);
		const stateCookie = start.headers.get('set-cookie').split(';', 1)[0];
		const invalid = await handleRequest(new Request(`https://atlas.test/api/auth/callback?code=c&state=wrong`, { headers: { cookie: stateCookie } }), env);
		assert.equal(invalid.status, 400);

		const calls = [];
		const fetchImpl = async (url, init) => {
			calls.push({ url: String(url), init });
			if (String(url).includes('/access_token')) return Response.json({ access_token: 'ephemeral' });
			return Response.json({ id: 42, login: 'learner' });
		};
		const callback = await handleRequest(new Request(`https://atlas.test/api/auth/callback?code=c&state=${authorize.searchParams.get('state')}`, { headers: { cookie: stateCookie } }), env, fetchImpl);
		assert.equal(callback.status, 302);
		assert.match(callback.headers.get('location'), /roadmap\/\?account=connected/);
		assert.equal(calls.length, 2);
		assert.match(calls[1].init.headers.authorization, /ephemeral/);
		assert.equal(calls.some((call) => call.init?.body?.includes('repo')), false);
		const sessionCookie = callback.headers.get('set-cookie').match(/atlas_account_session=([^;]+)/)?.[1];
		assert.ok(sessionCookie);
		const session = await handleRequest(new Request('https://atlas.test/api/auth/session', { headers: { cookie: `atlas_account_session=${sessionCookie}` } }), env);
		assert.deepEqual(await session.json(), { authenticated: true, id: '42', login: 'learner' });
	});
});
