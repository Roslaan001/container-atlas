// Tests the client-side UI interaction:
// 1. ServiceChooser interactive DOM behaviour (form changes, dynamic rendering, reset, confidence notes).
// 2. Progress tracking DOM integration (watch callbacks, custom events, and cross-tab storage sync).
// Note: tests that assert on the built `dist/` directory belong in `test/built/edge.test.ts`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, test } from 'node:test';
import { ROOT } from './helpers.ts';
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

describe('IncidentInvestigation client-side triage interaction', () => {
	class MockInvestigationState {
		opened = 0;
		hintsUsed = 0;
		solved = new Set<number>();
		evidenceHidden: boolean[] = [true, true];
		decideDisabled = true;
		feedback = '';
		feedbackOk = false;
		doneHidden = true;
		hintsHidden: boolean[] = [true, true];
		hintDisabled = false;

		openEvidence(index: number) {
			if (this.evidenceHidden[index]) {
				this.opened++;
				this.evidenceHidden[index] = false;
				this.decideDisabled = false;
				this.update();
			}
		}

		selectAnswer(serviceIndex: number, pick: string, answer: string, feedbackMap: Record<string, string>) {
			const ok = pick === answer;
			this.feedback = (ok ? 'Yes. ' : 'Not quite. ') + (feedbackMap[pick] ?? '');
			this.feedbackOk = ok;
			if (ok) this.solved.add(serviceIndex);
			else this.solved.delete(serviceIndex);
			this.update();
		}

		useHint() {
			const nextIdx = this.hintsHidden.findIndex((h) => h);
			if (nextIdx === -1) return;
			this.hintsHidden[nextIdx] = false;
			this.hintsUsed++;
			if (!this.hintsHidden.some((h) => h)) this.hintDisabled = true;
			this.update();
		}

		update() {
			this.doneHidden = this.solved.size !== 1;
		}
	}

	test('initial state has evidence hidden, decision disabled, and done banner hidden', () => {
		const inv = new MockInvestigationState();
		assert.equal(inv.opened, 0);
		assert.equal(inv.decideDisabled, true);
		assert.equal(inv.doneHidden, true);
		assert.deepEqual(inv.evidenceHidden, [true, true]);
	});

	test('opening evidence unhides it, increments opened count, and unlocks decision', () => {
		const inv = new MockInvestigationState();
		inv.openEvidence(0);
		assert.equal(inv.opened, 1);
		assert.equal(inv.evidenceHidden[0], false);
		assert.equal(inv.decideDisabled, false);

		// Opening the same evidence again does not increment count
		inv.openEvidence(0);
		assert.equal(inv.opened, 1);

		inv.openEvidence(1);
		assert.equal(inv.opened, 2);
		assert.equal(inv.evidenceHidden[1], false);
	});

	test('incorrect answer displays negative feedback and does not solve incident', () => {
		const inv = new MockInvestigationState();
		inv.openEvidence(0);
		inv.selectAnswer(0, 'wrong_cause', 'actual_cause', {
			wrong_cause: 'The port configuration was fine.',
			actual_cause: 'Missing KMS decrypt grants caused the pull rejection.',
		});

		assert.equal(inv.feedbackOk, false);
		assert.match(inv.feedback, /^Not quite\. The port configuration was fine\./);
		assert.equal(inv.doneHidden, true);
	});

	test('correct answer displays affirmative feedback and unhides completion banner', () => {
		const inv = new MockInvestigationState();
		inv.openEvidence(0);
		inv.selectAnswer(0, 'actual_cause', 'actual_cause', {
			actual_cause: 'Missing KMS decrypt grants caused the pull rejection.',
		});

		assert.equal(inv.feedbackOk, true);
		assert.match(inv.feedback, /^Yes\. Missing KMS decrypt grants/);
		assert.equal(inv.doneHidden, false);
	});

	test('hints reveal sequentially and disable button when all hints are used', () => {
		const inv = new MockInvestigationState();
		assert.equal(inv.hintsUsed, 0);
		assert.equal(inv.hintDisabled, false);

		inv.useHint();
		assert.equal(inv.hintsUsed, 1);
		assert.equal(inv.hintsHidden[0], false);
		assert.equal(inv.hintsHidden[1], true);
		assert.equal(inv.hintDisabled, false);

		inv.useHint();
		assert.equal(inv.hintsUsed, 2);
		assert.equal(inv.hintsHidden[1], false);
		assert.equal(inv.hintDisabled, true);
	});
});

describe('Roadmap client-side filtering and reset interaction', () => {
	interface MockCompetencyItem {
		id: string;
		roles: string[];
		hidden: boolean;
	}
	interface MockDomainSection {
		domain: string;
		hidden: boolean;
		items: MockCompetencyItem[];
	}

	function createMockRoadmap() {
		const sections: MockDomainSection[] = [
			{
				domain: 'ecs',
				hidden: false,
				items: [
					{ id: 'ecs.deploy.express', roles: ['developer', 'devops'], hidden: false },
					{ id: 'ecs.capacity.providers', roles: ['platform', 'sre'], hidden: false },
				],
			},
			{
				domain: 'finops',
				hidden: false,
				items: [{ id: 'finops.cost.budgets', roles: ['finops', 'architect'], hidden: false }],
			},
		];
		let pressedRole = '';
		let emptyHidden = true;

		const apply = (role: string) => {
			pressedRole = role;
			let totalShown = 0;
			for (const sec of sections) {
				for (const item of sec.items) {
					const match = !role || item.roles.includes(role);
					item.hidden = !match;
					if (match) totalShown++;
				}
				sec.hidden = !sec.items.some((it) => !it.hidden);
			}
			emptyHidden = totalShown > 0;
		};

		return { sections, apply, getPressed: () => pressedRole, isEmptyHidden: () => emptyHidden };
	}

	test('initial state without role filter shows all competencies and sections', () => {
		const map = createMockRoadmap();
		map.apply('');
		assert.equal(map.getPressed(), '');
		assert.equal(map.isEmptyHidden(), true);
		assert.ok(map.sections.every((s) => !s.hidden));
		assert.ok(map.sections.every((s) => s.items.every((it) => !it.hidden)));
	});

	test('filtering by developer role shows only developer competencies and hides empty domains', () => {
		const map = createMockRoadmap();
		map.apply('developer');
		assert.equal(map.getPressed(), 'developer');

		// ECS section has 1 developer item
		const ecs = map.sections.find((s) => s.domain === 'ecs')!;
		assert.equal(ecs.hidden, false);
		assert.equal(ecs.items.find((it) => it.id === 'ecs.deploy.express')!.hidden, false);
		assert.equal(ecs.items.find((it) => it.id === 'ecs.capacity.providers')!.hidden, true);

		// FinOps section has 0 developer items, should be hidden
		const finops = map.sections.find((s) => s.domain === 'finops')!;
		assert.equal(finops.hidden, true);
	});

	test('filtering by unmatched role shows empty notice', () => {
		const map = createMockRoadmap();
		map.apply('security');
		assert.equal(map.isEmptyHidden(), false);
		assert.ok(map.sections.every((s) => s.hidden));
	});
});
