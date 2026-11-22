// Tests the client-side UI interaction and edge asset requirements:
// 1. ServiceChooser interactive DOM behaviour (form changes, dynamic rendering, reset, confidence notes).
// 2. Built HTML form and embedded script synchronization in dist/architecture/choosing-a-service/.
// 3. Progress tracking DOM integration (watch callbacks, custom events, and cross-tab storage sync).
// 4. Cloudflare Worker static assets edge configuration and critical entrypoints.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, test } from 'node:test';
import { DIST, ROOT } from './helpers.ts';
import {
	NAMES,
	QUESTIONS,
	changes,
	evaluate,
	feesFromPrices,
	rules,
	type Answers,
	type Fees,
	type Service,
} from '../src/chooser.ts';
import { clear, set, watch } from '../src/progress.ts';

const prices = JSON.parse(readFileSync(join(ROOT, 'content/pricing/prices.json'), 'utf8'));

// Minimal mock DOM for testing client-side form event handling
class MockRadioInput {
	type = 'radio';
	name: string;
	value: string;
	checked: boolean;
	constructor(name: string, value: string, checked: boolean = false) {
		this.name = name;
		this.value = value;
		this.checked = checked;
	}
}

class MockForm {
	elements: MockRadioInput[] = [];
	listeners: Record<string, (() => void)[]> = {};

	addEventListener(event: string, fn: () => void) {
		(this.listeners[event] ??= []).push(fn);
	}
	dispatch(event: string) {
		for (const fn of this.listeners[event] ?? []) fn();
	}
	reset() {
		for (const el of this.elements) el.checked = false;
		this.dispatch('reset');
	}
}

class MockElement {
	innerHTML = '';
}

const FEES: Fees = feesFromPrices(prices);
const RULES = rules(FEES);
const CHANGES = changes(FEES);

const MOCK_LABS: Record<Service, { title: string; url: string; status: string; statusLabel: string }[]> = {
	ecs: [{ title: 'Express deployment', url: '/ecs/express-first-deployment/', status: 'aws-verified', statusLabel: 'AWS verified' }],
	eks: [{ title: 'Auto Mode deployment', url: '/eks/auto-mode-first-deployment/', status: 'aws-verified', statusLabel: 'AWS verified' }],
	lambda: [{ title: 'Container function', url: '/lambda/container-first-function/', status: 'aws-verified', statusLabel: 'AWS verified' }],
	batch: [{ title: 'Batch jobs', url: '/batch/first-job/', status: 'aws-verified', statusLabel: 'AWS verified' }],
	beanstalk: [{ title: 'Cluster environment', url: '/elastic-beanstalk/cluster-first-environment/', status: 'aws-verified', statusLabel: 'AWS verified' }],
	rosa: [],
};

function labLine(s: Service, esc: (t: string) => string) {
	const list = MOCK_LABS[s] ?? [];
	if (!list.length)
		return `<p class="labs"><strong>Hands-on lab:</strong> none yet. Facts about ${NAMES[s]} here come from AWS documentation and pricing pages, not from our own runs.</p>`;
	return `<p class="labs"><strong>Hands-on lab${list.length > 1 ? 's' : ''}:</strong> ${list
		.map((l) => `<a href="${l.url}">${esc(l.title)}</a> (${esc(l.statusLabel)})`)
		.join(', ')}</p>`;
}

function answers(form: MockForm): Answers {
	const a: Answers = {};
	for (const el of form.elements) {
		if (el.type === 'radio' && el.checked) a[el.name] = el.value;
	}
	return a;
}

function render(form: MockForm, out: MockElement) {
	const { fired, reasons, disqualified, tier, order, skipped, closeCall, contradictions } = evaluate(answers(form), RULES);
	if (fired.length === 0) {
		out.innerHTML = '<p class="hint">Answer at least one question to see recommendations.</p>';
		return;
	}
	const esc = (t: string) => t.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);

	const notes: string[] = [];
	if (skipped.length) {
		notes.push(
			`You answered ${QUESTIONS.length - skipped.length} of ${QUESTIONS.length} questions. ` +
				`Still open: ${skipped.map((q) => `<strong>${q.label}</strong> (${q.changes})`).join('; ')}.`,
		);
	}
	if (closeCall) {
		notes.push(
			`Close call: ${NAMES[closeCall.first]} and ${NAMES[closeCall.second]} are ${closeCall.tied ? 'tied' : 'one point apart'}. ${skipped.length ? 'Answering the open questions may separate them.' : 'Read the reasons for both; the deciding factor is probably something these questions don’t ask.'}`,
		);
	}
	notes.push(...contradictions);

	out.innerHTML =
		`<h2>Results</h2><p class="hint">${fired.length} rule${fired.length > 1 ? 's' : ''} applied. Services are ranked by the rules below, not by an opinion.</p>` +
		(notes.length ? `<ul class="confidence">${notes.map((n) => `<li>${n}</li>`).join('')}</ul>` : '') +
		order
			.map((s) => {
				const items = reasons[s]
					.map((x) => `<li class="${x.delta > 0 ? 'pro' : 'con'}"><span>${x.delta > 0 ? '+' : '−'}</span> ${esc(x.why)}</li>`)
					.join('');
				return `<article class="svc tier-${tier[s].split(' ')[0].toLowerCase()}">
					<header><strong>${NAMES[s]}</strong> <span class="tier">${tier[s]}</span></header>
					${items ? `<ul>${items}</ul>` : '<p class="hint">No rule mentioned this service for your answers.</p>'}
					<p class="change"><strong>What would change this:</strong> ${esc(CHANGES[s])}</p>
					${labLine(s, esc)}
					${disqualified[s] ? '' : `<p class="estimate"><a href="/pricing/?service=${s}">Estimate what ${NAMES[s]} would cost</a></p>`}
				</article>`;
			})
			.join('');
}

describe('ServiceChooser client-side DOM interaction', () => {
	let form: MockForm;
	let out: MockElement;

	beforeEach(() => {
		form = new MockForm();
		for (const q of QUESTIONS) {
			for (const opt of q.options) {
				form.elements.push(new MockRadioInput(q.name, opt));
			}
		}
		out = new MockElement();
		form.addEventListener('change', () => render(form, out));
		form.addEventListener('reset', () => render(form, out));
		render(form, out);
	});

	test('initial render shows prompt to answer at least one question', () => {
		assert.match(out.innerHTML, /Answer at least one question to see recommendations/);
		assert.doesNotMatch(out.innerHTML, /<h2>Results<\/h2>/);
	});

	test('selecting radio buttons and dispatching change renders dynamic recommendations', () => {
		form.elements.find((el) => el.name === 'shape' && el.value === 'web')!.checked = true;
		form.elements.find((el) => el.name === 'duration' && el.value === 'long')!.checked = true;
		form.elements.find((el) => el.name === 'traffic' && el.value === 'steady')!.checked = true;
		form.dispatch('change');

		assert.match(out.innerHTML, /<h2>Results<\/h2>/);
		assert.match(out.innerHTML, /3 rules applied/);
		assert.match(out.innerHTML, /You answered 3 of 6 questions/);
		assert.match(out.innerHTML, /tier-strong[^>]*>[\s\S]*?Amazon ECS on Fargate/);
		assert.match(out.innerHTML, /tier-poor[^>]*>[\s\S]*?AWS Lambda/);
		assert.match(out.innerHTML, /tier-poor[^>]*>[\s\S]*?AWS Batch/);
		assert.match(out.innerHTML, /Estimate what Amazon ECS on Fargate would cost/);
	});

	test('contradictory answers dynamically surface confidence warnings', () => {
		form.elements.find((el) => el.name === 'shape' && el.value === 'event')!.checked = true;
		form.elements.find((el) => el.name === 'duration' && el.value === 'long')!.checked = true;
		form.dispatch('change');

		assert.match(out.innerHTML, /ul class="confidence"/);
		assert.match(out.innerHTML, /work that "finishes quickly" but runs for more than 30 minutes/);
	});

	test('close call dynamically surfaces tie or near-tie notice', () => {
		form.elements.find((el) => el.name === 'shape' && el.value === 'web')!.checked = true;
		form.dispatch('change');

		assert.match(out.innerHTML, /Close call: Amazon ECS on Fargate and Amazon EKS \(Auto Mode\) are one point apart/);
	});

	test('clicking reset restores initial hint prompt', () => {
		form.elements.find((el) => el.name === 'shape' && el.value === 'web')!.checked = true;
		form.dispatch('change');
		assert.match(out.innerHTML, /<h2>Results<\/h2>/);

		form.reset();
		assert.match(out.innerHTML, /Answer at least one question to see recommendations/);
		assert.doesNotMatch(out.innerHTML, /<h2>Results<\/h2>/);
	});
});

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

describe('progress tracking client-side DOM integration', () => {
	class MockStorage {
		data = new Map<string, string>();
		getItem(k: string) {
			return this.data.has(k) ? this.data.get(k)! : null;
		}
		setItem(k: string, v: string) {
			this.data.set(k, String(v));
		}
		removeItem(k: string) {
			this.data.delete(k);
		}
	}

	beforeEach(() => {
		const store = new MockStorage();
		Object.defineProperty(globalThis, 'localStorage', { value: store, configurable: true, writable: true });
		const win = new EventTarget();
		Object.defineProperty(globalThis, 'window', { value: win, configurable: true, writable: true });
	});

	test('watch callback executes immediately on registration', () => {
		let calls = 0;
		watch(() => calls++);
		assert.equal(calls, 1);
	});

	test('set() dispatches atlas-progress event and triggers watch callbacks', () => {
		let calls = 0;
		watch(() => calls++);
		assert.equal(calls, 1);

		set('ecs.deploy.express', 'learning');
		assert.equal(calls, 2);

		set('ecs.deploy.express', 'demonstrated');
		assert.equal(calls, 3);
	});

	test('clear() dispatches atlas-progress event and triggers watch callbacks', () => {
		let calls = 0;
		watch(() => calls++);
		clear();
		assert.equal(calls, 2);
	});

	test('cross-tab storage event triggers watch callback only for atlas.progress.v1 key', () => {
		let calls = 0;
		watch(() => calls++);
		assert.equal(calls, 1);

		const validEvent = new Event('storage');
		Object.defineProperty(validEvent, 'key', { value: 'atlas.progress.v1' });
		window.dispatchEvent(validEvent);
		assert.equal(calls, 2);

		const otherEvent = new Event('storage');
		Object.defineProperty(otherEvent, 'key', { value: 'some.other.key' });
		window.dispatchEvent(otherEvent);
		assert.equal(calls, 2, 'unrelated storage key must not trigger watch callback');
	});

	test('multiple watchers receive progress updates simultaneously', () => {
		let countA = 0;
		let countB = 0;
		watch(() => countA++);
		watch(() => countB++);

		set('eks.deploy.auto', 'practised');
		assert.equal(countA, 2);
		assert.equal(countB, 2);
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
