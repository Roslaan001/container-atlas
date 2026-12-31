// The service chooser: lab availability, the documented scenarios, edge cases, and that the page can't drift from
// the logic. Expected scores in the scenarios were worked out by hand from the rules in src/chooser.ts.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { CONTRADICTIONS, QUESTIONS, SERVICE_ORDER, changes, effectText, evaluate, feesFromPrices, rules, type Answers } from '../src/chooser.ts';
import { groupLabsByService } from '../src/lab-services.ts';
import { ROOT, pages, published } from './helpers.ts';

const prices = JSON.parse(readFileSync(join(ROOT, 'content/pricing/prices.json'), 'utf8'));
const FEES = feesFromPrices(prices);
const RULES = rules(FEES);
const run = (a: Answers) => evaluate(a, RULES);
const fired = (a: Answers) => run(a).fired.map((r) => r.id);

// Lab availability, from the real content, the way labs.ts builds it.
const labs = groupLabsByService(
	pages()
		.filter((p) => published(p) && p.fm.atlas?.type === 'lab' && p.fm.atlas.lab)
		.map((p) => ({ section: p.section, title: p.fm.title, url: p.url, status: p.fm.atlas.status, duration_minutes: p.fm.atlas.lab.duration_minutes })),
);
const urls = (s: keyof typeof labs) => labs[s].map((l) => l.url);

describe('lab availability per service', () => {
	test('ECS lists the ECR-to-Fargate journey alongside the other ECS labs', () =>
		assert.deepEqual(urls('ecs').sort(), ['/ecs/ec2-capacity-provider-lab/', '/ecs/ecr-to-fargate-first-service/', '/ecs/express-first-deployment/', '/ecs/gateway-shared-ingress/', '/ecs/standard-fargate-service/']));
	test('EKS lists Auto Mode, ECR release, Kubernetes competency practice, and node comparison labs', () =>
		assert.deepEqual(urls('eks').sort(), ['/eks/auto-mode-first-deployment/', '/eks/ecr-to-eks-release/', '/eks/kubernetes-competency-practice/', '/eks/node-type-comparison/']));
	test('Lambda has the container image lab', () => assert.deepEqual(urls('lambda'), ['/lambda/container-first-function/']));
	test('AWS Batch has its lab', () => assert.deepEqual(urls('batch'), ['/batch/first-job/']));
	test('Elastic Beanstalk lists both the Standard and the Cluster lab', () =>
		assert.deepEqual(urls('beanstalk').sort(), ['/elastic-beanstalk/cluster-first-environment/', '/elastic-beanstalk/standard-first-environment/']));
	test('ROSA lists the existing-cluster application, SCC/NetworkPolicy, and GitOps/Pipelines/canary labs', () =>
		assert.deepEqual(urls('rosa').sort(), ['/rosa/first-application-lab/', '/rosa/gitops-pipelines-canary-lab/', '/rosa/scc-and-networkpolicy-lab/']));
	test('every listed lab carries its status label', () => {
		for (const s of SERVICE_ORDER) for (const l of labs[s]) assert.ok(l.statusLabel && l.statusLabel !== l.status, `${l.url}: status ${l.status} has no label`);
	});
	test('published hosted sandbox labs are outside the service chooser', () => {
		const sandboxLabs = pages().filter((p) => p.section === 'sandbox' && p.fm.atlas?.type === 'lab');
		assert.deepEqual(sandboxLabs.map((p) => p.url).sort(), ['/sandbox/ecs-private-service/', '/sandbox/lambda-container/']);
		for (const lab of sandboxLabs) {
			assert.ok(published(lab), `${lab.url} should be public beta guidance`);
			for (const service of SERVICE_ORDER) assert.ok(!urls(service).includes(lab.url), `${lab.url} should stay outside the ${service} chooser`);
		}
	});
	test('grouping is deterministic whatever order the labs come in', () => {
		const input = [
			{ section: 'elastic-beanstalk', title: 'B', url: '/b/', status: 'draft', duration_minutes: 60 },
			{ section: 'elastic-beanstalk', title: 'A', url: '/a/', status: 'draft', duration_minutes: 60 },
			{ section: 'elastic-beanstalk', title: 'C', url: '/c/', status: 'draft', duration_minutes: 30 },
			{ section: 'foundations', title: 'D', url: '/d/', status: 'draft', duration_minutes: 10 },
		];
		const expected = ['/c/', '/a/', '/b/'];
		assert.deepEqual(groupLabsByService(input).beanstalk.map((l) => l.url), expected);
		assert.deepEqual(groupLabsByService([...input].reverse()).beanstalk.map((l) => l.url), expected);
		for (const s of SERVICE_ORDER) assert.ok(!groupLabsByService(input)[s].some((l) => l.url === '/d/'), 'a foundations lab belongs to no service');
	});
});

describe('documented scenarios', () => {
	test('small team web app (container orchestration): ECS strong, Batch and Lambda ruled out', () => {
		const e = run({ shape: 'web', duration: 'long', traffic: 'steady', k8s: 'none', ops: 'small', org: 'none' });
		assert.deepEqual(e.score, { ecs: 5, eks: 0, lambda: -2, batch: -3, beanstalk: 2, rosa: -1 });
		assert.deepEqual(e.order, ['ecs', 'beanstalk', 'eks', 'rosa', 'lambda', 'batch']);
		assert.equal(e.tier.ecs, 'Strong fit');
		assert.equal(e.tier.batch, 'Poor fit');
		assert.equal(e.tier.lambda, 'Poor fit', 'a 30-minute limit rules Lambda out even though "small team" added a point');
		assert.equal(e.closeCall, null);
		assert.equal(e.skipped.length, 0);
	});
	test('Kubernetes API required: EKS strong and first', () => {
		const e = run({ shape: 'web', duration: 'long', traffic: 'steady', k8s: 'required', ops: 'platform', org: 'none' });
		assert.deepEqual(e.score, { ecs: 2, eks: 6, lambda: -3, batch: -3, beanstalk: 0, rosa: 2 });
		assert.deepEqual(e.order, ['eks', 'ecs', 'rosa', 'beanstalk', 'lambda', 'batch']);
		assert.equal(e.tier.eks, 'Strong fit');
	});
	test('long batch jobs (AWS Batch workloads): Batch strong and first', () => {
		const e = run({ shape: 'batch', duration: 'long', traffic: 'spiky', k8s: 'some', ops: 'platform', org: 'none' });
		assert.deepEqual(fired({ shape: 'batch', duration: 'long' }).sort(), ['batch-batch', 'long-jobs', 'long-running']);
		assert.deepEqual(e.score, { ecs: 1, eks: 1, lambda: -1, batch: 3, beanstalk: -1, rosa: -1 });
		assert.equal(e.order[0], 'batch');
		assert.equal(e.tier.batch, 'Strong fit');
		assert.equal(e.disqualified.lambda, true);
	});
	test('serverless: quick events with idle time put Lambda first', () => {
		const e = run({ shape: 'event', duration: 'short', traffic: 'spiky', k8s: 'none', ops: 'small', org: 'none' });
		assert.deepEqual(e.score, { ecs: 3, eks: -3, lambda: 5, batch: 0, beanstalk: 1, rosa: -3 });
		assert.deepEqual(e.order, ['lambda', 'ecs', 'beanstalk', 'batch', 'eks', 'rosa']);
		assert.equal(e.tier.lambda, 'Strong fit');
		assert.equal(e.tier.eks, 'Weak fit', 'three −1s are reasons against, not a disqualification');
		assert.equal(e.disqualified.eks, false);
	});
	test('organisation on OpenShift: ROSA first, ECS one point behind', () => {
		const e = run({ shape: 'web', duration: 'long', traffic: 'steady', k8s: 'some', ops: 'platform', org: 'openshift' });
		assert.deepEqual(e.score, { ecs: 3, eks: 2, lambda: -3, batch: -3, beanstalk: 1, rosa: 4 });
		assert.equal(e.order[0], 'rosa');
		assert.deepEqual(e.closeCall, { first: 'rosa', second: 'ecs', tied: false });
	});
	test('source-code deployment (Elastic Beanstalk use case): Beanstalk first', () => {
		const e = run({ shape: 'web', ops: 'small', org: 'paas' });
		assert.deepEqual(e.score, { ecs: 4, eks: 0, lambda: 1, batch: -3, beanstalk: 5, rosa: 0 });
		assert.equal(e.order[0], 'beanstalk');
		assert.equal(e.tier.beanstalk, 'Strong fit');
	});
	test('Kubernetes expertise moves EKS: none costs it a point, required adds three', () => {
		const base = { shape: 'web', duration: 'long', traffic: 'steady', ops: 'platform', org: 'none' };
		assert.equal(run({ ...base, k8s: 'some' }).score.eks - run({ ...base, k8s: 'none' }).score.eks, 1);
		assert.equal(run({ ...base, k8s: 'required' }).score.eks - run({ ...base, k8s: 'some' }).score.eks, 3);
		assert.deepEqual(fired({ k8s: 'some' }), [], '"some experience" is neutral');
	});
	test('operational complexity: a small team favours ECS, Lambda and Beanstalk over EKS and ROSA', () => {
		const small = run({ ops: 'small' }).score;
		const platform = run({ ops: 'platform' }).score;
		assert.deepEqual(small, { ecs: 1, eks: -1, lambda: 1, batch: 0, beanstalk: 1, rosa: -1 });
		assert.deepEqual(platform, { ecs: 0, eks: 1, lambda: 0, batch: 0, beanstalk: 0, rosa: 0 });
	});
	test('scaling: spiky traffic favours Lambda, steady traffic favours always-on compute', () => {
		assert.deepEqual(run({ traffic: 'spiky' }).score, { ecs: 0, eks: -1, lambda: 2, batch: 0, beanstalk: 0, rosa: -1 });
		assert.deepEqual(run({ traffic: 'steady' }).score, { ecs: 1, eks: 1, lambda: 0, batch: 0, beanstalk: 0, rosa: 0 });
	});
	test('GPU work rules out Lambda and counts against ECS on Fargate', () => {
		const e = run({ shape: 'gpu' });
		assert.equal(e.disqualified.lambda, true);
		assert.equal(e.score.ecs, -1);
		assert.equal(e.order[0], 'batch');
	});
});

describe('edge cases', () => {
	test('nothing answered: no rule fires, every question is open', () => {
		const e = run({});
		assert.equal(e.fired.length, 0, 'the page shows "Answer at least one question" for this');
		assert.equal(e.skipped.length, QUESTIONS.length);
		assert.deepEqual(e.order, SERVICE_ORDER);
		assert.ok(Object.values(e.score).every((v) => v === 0));
	});
	test('"No" to the organisation question counts as answered but changes no score', () => {
		const e = run({ org: 'none' });
		assert.equal(e.fired.length, 0);
		assert.equal(e.skipped.length, QUESTIONS.length - 1);
		assert.ok(!e.skipped.some((q) => q.name === 'org'));
	});
	test('partly answered: open questions are listed and a near-tie is flagged', () => {
		const e = run({ shape: 'gpu' });
		assert.deepEqual(e.skipped.map((q) => q.name), ['duration', 'traffic', 'k8s', 'ops', 'org']);
		assert.deepEqual(e.closeCall, { first: 'batch', second: 'eks', tied: false });
	});
	test('contradictory answers are pointed out', () => {
		assert.deepEqual(run({ shape: 'event', duration: 'long' }).contradictions, [CONTRADICTIONS[0].note]);
		assert.deepEqual(run({ shape: 'web', duration: 'short', traffic: 'spiky' }).contradictions, [CONTRADICTIONS[1].note]);
		assert.deepEqual(run({ org: 'openshift', k8s: 'none' }).contradictions, [CONTRADICTIONS[2].note]);
		assert.deepEqual(run({ shape: 'web', duration: 'long', traffic: 'steady' }).contradictions, []);
	});
	test('services with the same score are reported as tied, in a fixed order', () => {
		const e = run({ shape: 'web', duration: 'long', traffic: 'steady', k8s: 'some', ops: 'small', org: 'paas' });
		assert.equal(e.score.ecs, e.score.beanstalk);
		assert.deepEqual(e.closeCall, { first: 'ecs', second: 'beanstalk', tied: true });
	});
	test('unknown questions and unknown answers are ignored and count as unanswered', () => {
		const e = run({ shape: 'quantum', duration: 'long', colour: 'blue' });
		assert.deepEqual(e.answers, { duration: 'long' });
		assert.deepEqual(e.fired.map((r) => r.id), ['long-running']);
		assert.ok(e.skipped.some((q) => q.name === 'shape'));
	});
	test('every answer combination: deterministic, complete and never without a candidate', () => {
		// All 5 × 3 × 3 × 4 × 3 × 4 = 2,160 combinations, including unanswered (undefined) for each question.
		const choices = QUESTIONS.map((q) => [undefined, ...q.options]);
		let combos = 0;
		let noCandidate = 0;
		const walk = (i: number, a: Answers) => {
			if (i === QUESTIONS.length) {
				combos++;
				const e = run(a);
				assert.deepEqual(run({ ...a }), e, 'same answers, same result');
				assert.deepEqual([...e.order].sort(), [...SERVICE_ORDER].sort(), 'every service is ranked once');
				const ranked = e.order.filter((s) => !e.disqualified[s]);
				assert.deepEqual(e.order.slice(0, ranked.length), ranked, 'ruled-out services come last');
				for (let k = 1; k < ranked.length; k++) assert.ok(e.score[ranked[k - 1]] >= e.score[ranked[k]], 'ranked by score');
				if (e.fired.length && e.score[ranked[0]] < 1) {
					// No suitable service: rules fired, but none in favour of anything. The page must then say why the
					// result is weak: the workload question is still open, and the leaders are tied.
					noCandidate++;
					assert.ok(e.skipped.some((q) => q.name === 'shape'), `${JSON.stringify(a)}: no candidate with the workload answered`);
					assert.ok(e.closeCall?.tied, `${JSON.stringify(a)}: no candidate, but no tie reported`);
					assert.ok(SERVICE_ORDER.every((s) => e.tier[s] === 'Weak fit' || e.tier[s] === 'Poor fit'));
				}
				return;
			}
			for (const v of choices[i]) walk(i + 1, v === undefined ? a : { ...a, [QUESTIONS[i].name]: v });
		};
		walk(0, {});
		assert.equal(combos, 2160);
		// "No suitable service" happens only for 12 partial answer sets: "runs longer than 30 minutes", optionally with
		// spiky traffic, a platform team, some Kubernetes or no organisation constraint, and the workload unanswered.
		// Only rules against something fire, so every service is a weak or poor fit.
		assert.equal(noCandidate, 12);
	});
});

describe('the page cannot drift from the logic', () => {
	test("the form's radio buttons are exactly the questions and options the logic knows", () => {
		const src = readFileSync(join(ROOT, 'apps/website/src/components/ServiceChooser.astro'), 'utf8');
		const form: Record<string, string[]> = {};
		for (const [, name, value] of src.matchAll(/<input type="radio" name="(\w+)" value="(\w+)"/g)) (form[name] ??= []).push(value);
		assert.deepEqual(form, Object.fromEntries(QUESTIONS.map((q) => [q.name, q.options])));
	});
	test('rules have unique ids, known services and effects from the published scale', () => {
		assert.equal(new Set(RULES.map((r) => r.id)).size, RULES.length);
		for (const r of RULES) {
			for (const [s, d] of Object.entries(r.effects)) {
				assert.ok((SERVICE_ORDER as string[]).includes(s), `${r.id}: unknown service ${s}`);
				assert.ok([-3, -1, 1, 2, 3].includes(d!), `${r.id}: effect ${d} isn't on the scale`);
			}
			assert.ok(r.why && r.brief && r.label, `${r.id}: missing text`);
		}
	});
	test('every service has a "what would change this" line', () => {
		for (const s of SERVICE_ORDER) assert.ok(changes(FEES)[s].length > 20, s);
	});
	test('the rules table text groups effects by size', () => {
		assert.equal(effectText({ ecs: 2, eks: 1, beanstalk: 1, rosa: 1, batch: -3 }), 'ECS +2; EKS, Beanstalk, ROSA +1; Batch −3');
	});
	test('quoted fees come from the price file: the cheapest Region for EKS', () => {
		const f = feesFromPrices({
			rosa: { cluster_per_hour: 0.03, worker_per_4_vcpu_hour: 0.171, checked_on: '2026-01-01' },
			regions: { a: { eks: { cluster_hour: 0.12 } }, b: { eks: { cluster_hour: 0.1 } }, c: { eks: {} } },
		});
		assert.deepEqual(f, { eksCluster: '0.10', rosaCluster: '0.03', rosaWorker: '0.171', rosaChecked: '2026-01-01' });
		assert.ok(RULES.find((r) => r.id === 'spiky-idle')!.why.includes(`US$${FEES.eksCluster}`));
	});
});
