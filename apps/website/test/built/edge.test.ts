// Post-build validation of the chooser HTML, script synchronization, and Cloudflare static assets edge bundle.
// Runs after `astro build` (in `npm run test:built`).
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { DIST, ROOT } from '../helpers.ts';
import { QUESTIONS } from '../../src/chooser.ts';

describe('built chooser HTML and script synchronization', () => {
	const chooserHtmlPath = join(DIST, 'architecture/choosing-a-service/index.html');

	test('built choosing-a-service page contains chooser form and results container', () => {
		assert.ok(existsSync(chooserHtmlPath), 'choosing-a-service HTML exists in dist/');
		const html = readFileSync(chooserHtmlPath, 'utf8');

		assert.match(html, /<form class="chooser" id="chooser"/);
		assert.match(html, /<section[^>]*id="chooser-results"[^>]*class="results"/);
		assert.match(html, /<button type="reset"[^>]*>Start again<\/button>/);
	});

	test('all QUESTIONS and options from chooser.ts exist as radio inputs in built HTML', () => {
		const html = readFileSync(chooserHtmlPath, 'utf8');
		for (const q of QUESTIONS) {
			for (const opt of q.options) {
				const regex = new RegExp(`name="${q.name}"[^>]*value="${opt}"`);
				assert.match(html, regex, `missing radio input ${q.name}=${opt} in built HTML`);
			}
		}
	});

	test('embedded JSON scripts contain valid labs and fees data', () => {
		const html = readFileSync(chooserHtmlPath, 'utf8');
		const labsMatch = html.match(/<script type="application\/json" id="chooser-labs">([\s\S]*?)<\/script>/);
		assert.ok(labsMatch, 'missing chooser-labs embedded script');
		const parsedLabs = JSON.parse(labsMatch[1]);
		assert.ok(parsedLabs.ecs && parsedLabs.eks && parsedLabs.lambda && parsedLabs.batch && parsedLabs.beanstalk);

		const feesMatch = html.match(/<script type="application\/json" id="chooser-fees">([\s\S]*?)<\/script>/);
		assert.ok(feesMatch, 'missing chooser-fees embedded script');
		const parsedFees = JSON.parse(feesMatch[1]);
		assert.equal(parsedFees.eksCluster, '0.10');
		assert.equal(parsedFees.rosaCluster, '0.25');
	});

	test('bundled client-side script exists in dist/_astro/', () => {
		const html = readFileSync(chooserHtmlPath, 'utf8');
		const scriptMatch = html.match(/src="(\/_astro\/ServiceChooser[^"]+\.js)"/);
		assert.ok(scriptMatch, 'missing ServiceChooser script bundle reference');
		const scriptPath = join(DIST, scriptMatch[1]);
		assert.ok(existsSync(scriptPath), `script bundle file ${scriptMatch[1]} exists`);
	});
});

describe('Cloudflare Worker static edge bundle validation', () => {
	test('wrangler configuration routes to dist and specifies 404-page handling', () => {
		const wranglerPath = join(ROOT, 'apps/website/wrangler.jsonc');
		assert.ok(existsSync(wranglerPath), 'wrangler.jsonc exists');
		const content = readFileSync(wranglerPath, 'utf8');
		assert.match(content, /"directory":\s*"\.\/dist"/);
		assert.match(content, /"not_found_handling":\s*"404-page"/);
	});

	test('custom 404 page exists and contains helpful navigation links', () => {
		const notFoundPath = join(DIST, '404.html');
		assert.ok(existsSync(notFoundPath), '404.html exists in dist/');
		const html = readFileSync(notFoundPath, 'utf8');
		assert.match(html, /404/);
		assert.match(html, /href="\/"/);
	});

	test('critical landing pages and entrypoints exist in dist/', () => {
		const routes = [
			'index.html',
			'roadmap/index.html',
			'paths/index.html',
			'labs/index.html',
			'pricing/index.html',
			'architecture/choosing-a-service/index.html',
		];
		for (const r of routes) {
			const p = join(DIST, r);
			assert.ok(existsSync(p), `expected route ${r} to exist in dist/`);
		}
	});

	test('critical assets referenced in dist/index.html exist on disk', () => {
		const html = readFileSync(join(DIST, 'index.html'), 'utf8');
		const assetMatches = [...html.matchAll(/(?:src|href)="(\/_astro\/[^"]+\.(?:css|js))"/g)];
		assert.ok(assetMatches.length > 0, 'index.html should reference astro bundles');
		for (const [, assetUrl] of assetMatches) {
			const assetPath = join(DIST, assetUrl);
			assert.ok(existsSync(assetPath), `asset ${assetUrl} exists in dist`);
		}
	});
});
