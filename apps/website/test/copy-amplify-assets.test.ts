import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { copyAmplifyAssets, DISALLOW_ALL_ROBOTS, listPublicFiles } from '../../../scripts/copy-amplify-assets.mjs';

function makeFixture() {
	const dir = mkdtempSync(join(tmpdir(), 'atlas-amplify-assets-'));
	mkdirSync(join(dir, 'dist/client/pagefind'), { recursive: true });
	mkdirSync(join(dir, '.amplify/static'), { recursive: true });
	mkdirSync(join(dir, 'public/.well-known'), { recursive: true });
	writeFileSync(join(dir, 'dist/client/sitemap-index.xml'), '<sitemapindex/>');
	writeFileSync(join(dir, 'dist/client/sitemap-0.xml'), '<urlset/>');
	writeFileSync(join(dir, 'dist/client/pagefind/pagefind.js'), 'export {};');
	writeFileSync(join(dir, 'dist/client/robots.txt'), 'User-agent: *\nAllow: /\n');
	writeFileSync(join(dir, 'public/robots.txt'), 'User-agent: *\nAllow: /\n');
	writeFileSync(join(dir, 'public/.well-known/security.txt'), 'Contact: mailto:security@example.com\n');
	writeFileSync(
		join(dir, '.amplify/deployment-manifest.json'),
		JSON.stringify({
			routes: [
				{ source: '^/_astro/.*$', target: { kind: 'static', cacheControl: 'public, max-age=31536000, immutable' } },
				{ source: '^(?:\\/(.*?))?\\/?$', target: { kind: 'compute' } },
			],
		}),
	);
	return dir;
}

describe('copy-amplify-assets', () => {
	test('lists public files recursively including nested directories', async () => {
		const dir = makeFixture();
		try {
			const files = await listPublicFiles(join(dir, 'public'));
			assert.deepEqual(files, ['.well-known/security.txt', 'robots.txt']);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});

	test('routes nested public files ahead of compute and writes Disallow robots.txt for previews', async () => {
		const dir = makeFixture();
		try {
			await copyAmplifyAssets({ website: dir, disallowRobots: true });
			assert.equal(readFileSync(join(dir, '.amplify/static/robots.txt'), 'utf8'), DISALLOW_ALL_ROBOTS);
			const manifest = JSON.parse(readFileSync(join(dir, '.amplify/deployment-manifest.json'), 'utf8')) as {
				routes: Array<{ source: string; target?: { kind?: string; cacheControl?: string } }>;
			};
			const computeIdx = manifest.routes.findIndex((route) => route.target?.kind === 'compute');
			const nestedIdx = manifest.routes.findIndex((route) => new RegExp(route.source).test('/.well-known/security.txt'));
			assert.ok(nestedIdx !== -1 && nestedIdx < computeIdx, 'nested public file should route to static ahead of compute');
			assert.equal(manifest.routes[nestedIdx].target?.kind, 'static');
			assert.equal(manifest.routes[nestedIdx].target?.cacheControl, 'public, max-age=0, must-revalidate');
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});
});
