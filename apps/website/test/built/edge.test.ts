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

describe('built learning paths HTML validation', () => {
	const pathsHtmlPath = join(DIST, 'paths/index.html');

	test('built paths page exists and renders role sections', () => {
		assert.ok(existsSync(pathsHtmlPath), 'paths/index.html exists in dist/');
		const html = readFileSync(pathsHtmlPath, 'utf8');
		assert.match(html, /id="developer"/);
		assert.match(html, /id="devops"/);
		assert.match(html, /id="platform"/);
	});

	test('built paths page renders coverage classification badges', () => {
		const html = readFileSync(pathsHtmlPath, 'utf8');
		assert.match(html, /class="[^"]*badge--lesson[^"]*"/);
		assert.match(html, /class="[^"]*badge--lab[^"]*"/);
		assert.match(html, /class="[^"]*badge--incident[^"]*"/);
	});

	test('published EKS lessons are rendered with lesson badge and not planned', () => {
		const html = readFileSync(pathsHtmlPath, 'utf8');

		// Match the li element for eks.concepts.workloads
		const workloadMatch = html.match(/<li[^>]*data-competency="eks\.concepts\.workloads"[\s\S]*?<\/li>/);
		assert.ok(workloadMatch, 'eks.concepts.workloads list item found');
		assert.match(workloadMatch[0], /badge--lesson/);
		assert.match(workloadMatch[0], /href="\/eks\/workloads\/"/);
		assert.doesNotMatch(workloadMatch[0], /badge--planned/);

		// Match the li element for eks.ingress.load-balancing
		const lbMatch = html.match(/<li[^>]*data-competency="eks\.ingress\.load-balancing"[\s\S]*?<\/li>/);
		assert.ok(lbMatch, 'eks.ingress.load-balancing list item found');
		assert.match(lbMatch[0], /badge--lesson/);
		assert.match(lbMatch[0], /href="\/eks\/load-balancing\/"/);
		assert.doesNotMatch(lbMatch[0], /badge--planned/);
	});

	test('eks.auto-mode.nodepools is rendered with lesson badge and links to dedicated lesson', () => {
		const html = readFileSync(pathsHtmlPath, 'utf8');
		const nodeMatch = html.match(/<li[^>]*data-competency="eks\.auto-mode\.nodepools"[\s\S]*?<\/li>/);
		assert.ok(nodeMatch, 'eks.auto-mode.nodepools list item found');
		assert.match(nodeMatch[0], /badge--lesson/);
		assert.match(nodeMatch[0], /href="\/eks\/auto-mode-nodepools\/"/);
		assert.doesNotMatch(nodeMatch[0], /badge--planned/);
	});

	test('incident-only competencies render with incident badge', () => {
		const html = readFileSync(pathsHtmlPath, 'utf8');
		const incidentMatch = html.match(/<li[^>]*data-competency="batch\.diagnose\.stuck-jobs"[\s\S]*?<\/li>/);
		assert.ok(incidentMatch, 'batch.diagnose.stuck-jobs list item found');
		assert.match(incidentMatch[0], /badge--incident/);
		assert.match(incidentMatch[0], /Incident-based/);
		assert.doesNotMatch(incidentMatch[0], /badge--planned/);
	});
});

describe('built pricing page and estimator synchronization', () => {
	const pricingHtmlPath = join(DIST, 'pricing/index.html');

	test('pricing page exists and contains form and embedded prices JSON', () => {
		assert.ok(existsSync(pricingHtmlPath), 'pricing/index.html exists in dist/');
		const html = readFileSync(pricingHtmlPath, 'utf8');

		assert.match(html, /<form[^>]*id="est"/);
		assert.match(html, /<section[^>]*id="est-out"/);

		const pricesMatch = html.match(/<script type="application\/json" id="est-prices">([\s\S]*?)<\/script>/);
		assert.ok(pricesMatch, 'missing est-prices embedded script');
		const prices = JSON.parse(pricesMatch[1]);
		assert.ok(prices.regions && prices.regions['us-east-1']);
		assert.ok(prices.rosa && prices.rosa.cluster_per_hour);
	});

	test('all 8 supported platforms exist in platform selector', () => {
		const html = readFileSync(pricingHtmlPath, 'utf8');
		const platforms = [
			'ecs-fargate',
			'ecs-ec2',
			'eks-auto',
			'eks-mng',
			'eks-fargate',
			'beanstalk',
			'rosa',
			'lambda',
		];
		for (const p of platforms) {
			assert.match(html, new RegExp(`<option[^>]*value="${p}"`), `missing platform option ${p}`);
		}
	});

	test('all application presets exist in preset selector', () => {
		const html = readFileSync(pricingHtmlPath, 'utf8');
		const presets = ['three-tier', 'web-db', 'single', 'jobs', 'custom'];
		for (const p of presets) {
			assert.match(html, new RegExp(`<option[^>]*value="${p}"`), `missing preset option ${p}`);
		}
	});

	test('dynamic toggle attributes exist on form fields', () => {
		const html = readFileSync(pricingHtmlPath, 'utf8');
		assert.match(html, /data-for=/);
		assert.match(html, /data-needs=/);
		assert.match(html, /data-db=/);
	});
});

describe('built incident pages interactive investigation verification', () => {
	test('incident page contains interactive investigation widget with valid data-inv', () => {
		const incidentPath = join(DIST, 'incidents/exit-code-137/index.html');
		assert.ok(existsSync(incidentPath), 'exit-code-137 exists in dist/');
		const html = readFileSync(incidentPath, 'utf8');

		assert.match(html, /<details class="investigation"/);
		const dataInvMatch = html.match(/data-inv="([^"]+)"/);
		assert.ok(dataInvMatch, 'data-inv attribute found');
		const data = JSON.parse(dataInvMatch[1].replace(/&quot;/g, '"'));
		assert.ok(data.services && data.services.length > 0);
		assert.ok(data.services[0].answer);
		assert.ok(data.services[0].feedback);

		assert.match(html, /class="[^"]*inv-open[^"]*"/);
		assert.match(html, /class="[^"]*inv-decide[^"]*"/);
		assert.match(html, /class="[^"]*inv-done[^"]*"/);
	});
});

describe('built roadmap interactive elements verification', () => {
	const roadmapPath = join(DIST, 'roadmap/index.html');

	test('roadmap contains role filter buttons and reset button', () => {
		assert.ok(existsSync(roadmapPath), 'roadmap/index.html exists in dist/');
		const html = readFileSync(roadmapPath, 'utf8');

		const roles = ['developer', 'devops', 'sre', 'platform', 'architect', 'security', 'finops'];
		for (const r of roles) {
			assert.match(html, new RegExp(`data-role="${r}"`), `missing filter button for role ${r}`);
		}

		assert.match(html, /class="[^"]*progress-reset[^"]*"/);
		assert.match(html, /class="[^"]*progress-total[^"]*"/);
	});
});

describe('built news page integrity', () => {
	const newsPath = join(DIST, 'news/index.html');

	test('news page exists and contains official feed links and disclaimer', () => {
		assert.ok(existsSync(newsPath), 'news/index.html exists in dist/');
		const html = readFileSync(newsPath, 'utf8');

		assert.match(html, /AWS container news/);
		assert.match(html, /https:\/\/aws\.amazon\.com\/new\//);
		assert.match(html, /https:\/\/aws\.amazon\.com\/blogs\/containers\//);
	});
});
