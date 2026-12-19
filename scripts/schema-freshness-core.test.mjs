import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareUpstreamSchema, fetchUpstreamSchema, sha256, validateSchemaSource } from './schema-freshness-core.mjs';

const source = {
	repository: 'datreeio/CRDs-catalog',
	path: 'karpenter.sh/nodepool_v1.json',
	ref: 'main',
	commit: '3b743852b824013b4c6f16fbe7668882adb3e9af',
	sha256: 'a'.repeat(64),
};

test('validates pinned source identity, path, commit, ref and content digest', () => {
	assert.deepEqual(validateSchemaSource(source), []);
	assert.ok(validateSchemaSource({ ...source, repository: 'https://example.com' }).includes('source.repository must use owner/repository form'));
	assert.ok(validateSchemaSource({ ...source, path: '../private.json' }).includes('source.path must be a safe repository-relative path'));
	assert.ok(validateSchemaSource({ ...source, commit: 'main' }).includes('source.commit must be a full 40-character Git commit SHA'));
	assert.ok(validateSchemaSource({ ...source, sha256: 'not-a-checksum' }).includes('source.sha256 must be a 64-character lowercase SHA-256 digest'));
});

test('hashes schema bytes with SHA-256', () => {
	assert.equal(sha256('schema'), 'df0ad6e43880f09c90ebf95f19110178aba6890df0010ebda7485029e2b543b4');
});

test('upstream source differences and deletions create review signals only', () => {
	const current = compareUpstreamSchema({ source }, { notFound: false, sha256: source.sha256 });
	const changed = compareUpstreamSchema({ source }, { notFound: false, sha256: 'b'.repeat(64) });
	const missing = compareUpstreamSchema({ source }, { notFound: true });
	assert.equal(current.status, 'current');
	assert.equal(changed.status, 'review');
	assert.match(changed.detail, /upstream content differs/);
	assert.equal(missing.status, 'review');
	assert.match(missing.detail, /source file no longer exists/);
});

test('fetches upstream contents with GitHub API headers and returns the content digest', async () => {
	let requestedUrl;
	let receivedOptions;
	const content = Buffer.from('{"type":"object"}');
	const result = await fetchUpstreamSchema(source, {
		token: 'test-token',
		sleepImpl: async () => {},
		fetchImpl: async (url, options) => {
			requestedUrl = url;
			receivedOptions = options;
			return { ok: true, status: 200, json: async () => ({ type: 'file', encoding: 'base64', content: content.toString('base64') }) };
		},
	});
	assert.equal(requestedUrl, 'https://api.github.com/repos/datreeio/CRDs-catalog/contents/karpenter.sh/nodepool_v1.json?ref=main');
	assert.equal(receivedOptions.headers.authorization, 'Bearer test-token');
	assert.equal(result.sha256, sha256(content));
	assert.equal(result.notFound, false);
});

test('returns a reviewable missing-file result instead of failing freshness checks', async () => {
	const result = await fetchUpstreamSchema(source, {
		token: '',
		sleepImpl: async () => {},
		fetchImpl: async () => ({ ok: false, status: 404 }),
	});
	assert.equal(result.notFound, true);
});

test('retries transient GitHub API failures', async () => {
	let attempts = 0;
	const content = Buffer.from('{}');
	const result = await fetchUpstreamSchema(source, {
		token: '',
		sleepImpl: async () => {},
		fetchImpl: async () => {
			attempts++;
			if (attempts === 1) return { ok: false, status: 503 };
			return { ok: true, status: 200, json: async () => ({ type: 'file', encoding: 'base64', content: content.toString('base64') }) };
		},
	});
	assert.equal(attempts, 2);
	assert.equal(result.sha256, sha256(content));
});
