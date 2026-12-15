import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareReleaseVersions, fetchLatestRelease, parseReleaseVersion, validateVersionWatch } from './version-watch-core.mjs';

test('parses stable release tags with or without a v prefix', () => {
	assert.deepEqual(parseReleaseVersion('v1.27.3'), [1, 27, 3]);
	assert.deepEqual(parseReleaseVersion('2.0.0'), [2, 0, 0]);
	assert.equal(parseReleaseVersion('v1.2'), null);
	assert.equal(parseReleaseVersion('latest'), null);
});

test('compares release versions by numeric major, minor, and patch components', () => {
	assert.equal(compareReleaseVersions('v2.0.0', '1.99.99'), 1);
	assert.equal(compareReleaseVersions('1.10.0', '1.9.9'), 1);
	assert.equal(compareReleaseVersions('1.8.5', '1.8.6'), -1);
	assert.equal(compareReleaseVersions('v3.1.6', '3.1.6'), 0);
	assert.throws(() => compareReleaseVersions('stable', '3.1.6'), /stable x\.y\.z/);
});

test('accepts a safe GitHub release watch and rejects unsafe or incomplete entries', () => {
	assert.deepEqual(validateVersionWatch({
		page: 'docs/practices/supply-chain-verification.md',
		product: 'Cosign',
		repository: 'sigstore/cosign',
		tested_version: '3.1.6',
	}), []);
	assert.ok(validateVersionWatch({
		page: '../secrets.md',
		product: '',
		repository: 'https://example.com',
		tested_version: 'latest',
	}).length >= 4);
});

test('reads and validates latest GitHub stable release tags', async () => {
	let requestedUrl;
	let receivedOptions;
	const latest = await fetchLatestRelease('sigstore/cosign', async (url, options) => {
		requestedUrl = url;
		receivedOptions = options;
		assert.equal(options.headers.accept, 'application/vnd.github+json');
		assert.equal(options.headers.authorization, undefined);
		assert.ok(options.signal instanceof AbortSignal);
		return { ok: true, json: async () => ({ tag_name: 'v3.2.0' }) };
	}, async () => {}, '');
	assert.equal(requestedUrl, 'https://api.github.com/repos/sigstore/cosign/releases/latest');
	assert.ok(receivedOptions.signal instanceof AbortSignal);
	assert.equal(latest, 'v3.2.0');
	await assert.rejects(fetchLatestRelease('sigstore/cosign', async () => ({ ok: false, status: 404 }), async () => {}, ''), /HTTP 404/);
	await assert.rejects(fetchLatestRelease('sigstore/cosign', async () => ({ ok: true, json: async () => ({ tag_name: 'rolling' }) }), async () => {}, ''), /not a stable x\.y\.z version/);
});

test('attaches Bearer token when provided', async () => {
	let authHeader;
	const latest = await fetchLatestRelease('sigstore/cosign', async (_url, options) => {
		authHeader = options.headers.authorization;
		return { ok: true, json: async () => ({ tag_name: 'v3.2.0' }) };
	}, async () => {}, 'test-token');
	assert.equal(authHeader, 'Bearer test-token');
	assert.equal(latest, 'v3.2.0');
});

test('retries transient GitHub API failures', async () => {
	let attempts = 0;
	const latest = await fetchLatestRelease('anchore/syft', async () => {
		attempts++;
		if (attempts === 1) return { ok: false, status: 503 };
		return { ok: true, json: async () => ({ tag_name: 'v1.58.0' }) };
	}, async () => {});
	assert.equal(attempts, 2);
	assert.equal(latest, 'v1.58.0');
});
