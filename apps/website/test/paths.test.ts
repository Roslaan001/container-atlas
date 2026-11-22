import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { classifyCompetency, type CompetencyPage } from '../src/competency-coverage.ts';
import { competencies, pages, published } from './helpers.ts';

const allDocs = pages();
const publishedDocs = allDocs.filter(published);
const allComps = competencies();
const eksComps = allComps.filter((c) => c.domain === 'eks');

// Build mapping from competency ID to list of covering published pages
const pagesByCompetency = new Map<string, CompetencyPage[]>();
for (const doc of publishedDocs) {
	const compRefs = doc.fm.atlas?.competencies ?? [];
	for (const ref of compRefs) {
		const refId = typeof ref === 'string' ? ref : ref.id;
		const list = pagesByCompetency.get(refId) ?? [];
		list.push({
			title: doc.fm.title ?? doc.file,
			href: doc.url,
			type: doc.fm.atlas?.type ?? 'unknown',
		});
		pagesByCompetency.set(refId, list);
	}
}

describe('classifyCompetency logic', () => {
	test('empty pages array returns planned status', () => {
		const res = classifyCompetency([]);
		assert.equal(res.type, 'planned');
		assert.equal(res.badge, 'Planned');
		assert.equal(res.isPlanned, true);
		assert.equal(res.isLessonBacked, false);
		assert.equal(res.primaryPage, undefined);
	});

	test('undefined pages returns planned status', () => {
		const res = classifyCompetency(undefined as unknown as CompetencyPage[]);
		assert.equal(res.type, 'planned');
		assert.equal(res.badge, 'Planned');
		assert.equal(res.isPlanned, true);
	});

	test('competency with a lesson is classified as lesson and not planned', () => {
		const res = classifyCompetency([
			{ title: 'Kubernetes Workloads', href: '/eks/workloads/', type: 'lesson' },
		]);
		assert.equal(res.type, 'lesson');
		assert.equal(res.badge, 'Lesson');
		assert.equal(res.isLessonBacked, true);
		assert.equal(res.isPlanned, false);
		assert.equal(res.primaryPage?.href, '/eks/workloads/');
	});

	test('competency with both a lesson and an incident prefers lesson', () => {
		const res = classifyCompetency([
			{ title: 'CrashLoopBackOff Incident', href: '/incidents/crashloop/', type: 'incident' },
			{ title: 'Kubernetes Workloads', href: '/eks/workloads/', type: 'lesson' },
		]);
		assert.equal(res.type, 'lesson');
		assert.equal(res.badge, 'Lesson');
		assert.equal(res.isLessonBacked, true);
		assert.equal(res.isIncidentOnly, false);
		assert.equal(res.primaryPage?.type, 'lesson');
	});

	test('competency with a lab is classified as lab', () => {
		const res = classifyCompetency([
			{ title: 'EKS Auto Mode Lab', href: '/eks/auto-mode-first-deployment/', type: 'lab' },
		]);
		assert.equal(res.type, 'lab');
		assert.equal(res.badge, 'Lab');
		assert.equal(res.isLabBacked, true);
		assert.equal(res.isLessonBacked, false);
	});

	test('competency with only an incident is classified as incident-based (partial coverage)', () => {
		const res = classifyCompetency([
			{ title: 'Auto Mode No Nodes Incident', href: '/incidents/auto-mode-no-nodes/', type: 'incident' },
		]);
		assert.equal(res.type, 'incident');
		assert.equal(res.badge, 'Incident-based');
		assert.equal(res.isIncidentOnly, true);
		assert.equal(res.isLessonBacked, false);
		assert.equal(res.isPlanned, false);
	});

	test('competency with a practice is classified as practice', () => {
		const res = classifyCompetency([
			{ title: 'Handle SIGTERM', href: '/practices/handle-sigterm/', type: 'practice' },
		]);
		assert.equal(res.type, 'practice');
		assert.equal(res.badge, 'Practice');
		assert.equal(res.isLessonBacked, false);
		assert.equal(res.isPlanned, false);
	});
});

describe('EKS competencies coverage integrity', () => {
	test('all 16 EKS competencies are registered in competency catalog', () => {
		assert.equal(eksComps.length, 16, `Expected 16 EKS competencies, found ${eksComps.length}`);
	});

	test('all 16 EKS competencies have published content (none are planned)', () => {
		for (const comp of eksComps) {
			const pages = pagesByCompetency.get(comp.id) ?? [];
			const status = classifyCompetency(pages);
			assert.notEqual(
				status.type,
				'planned',
				`EKS competency ${comp.id} ("${comp.title}") has no published content and was marked planned`,
			);
		}
	});

	test('all published EKS lessons are correctly classified as lesson-backed', () => {
		const expectedLessons = [
			'eks.concepts.workloads',
			'eks.networking.pod-ips',
			'eks.ingress.load-balancing',
			'eks.iam.pod-identity',
			'eks.storage.volumes',
			'eks.autoscaling.pods',
			'eks.operations.upgrades',
		];

		for (const compId of expectedLessons) {
			const pages = pagesByCompetency.get(compId) ?? [];
			const status = classifyCompetency(pages);
			assert.equal(
				status.type,
				'lesson',
				`Expected ${compId} to have type 'lesson', got '${status.type}'`,
			);
			assert.equal(
				status.badge,
				'Lesson',
				`Expected ${compId} to have badge 'Lesson', got '${status.badge}'`,
			);
			assert.equal(
				status.isLessonBacked,
				true,
				`Expected ${compId} to be lesson-backed`,
			);
			assert.equal(
				status.isPlanned,
				false,
				`Expected ${compId} to not be planned`,
			);
		}
	});

	test('eks.deploy.auto-first is classified as lab', () => {
		const pages = pagesByCompetency.get('eks.deploy.auto-first') ?? [];
		const status = classifyCompetency(pages);
		assert.equal(status.type, 'lab');
		assert.equal(status.badge, 'Lab');
		assert.equal(status.isLabBacked, true);
	});

	test('eks.auto-mode.nodepools is classified as incident-based partial coverage', () => {
		const pages = pagesByCompetency.get('eks.auto-mode.nodepools') ?? [];
		const status = classifyCompetency(pages);
		assert.equal(status.type, 'incident');
		assert.equal(status.badge, 'Incident-based');
		assert.equal(status.isIncidentOnly, true);
		assert.equal(status.isLessonBacked, false);
		assert.equal(status.isPlanned, false);
	});

	test('no published lesson across any domain is marked planned', () => {
		const allLessonPages = publishedDocs.filter((p) => p.fm.atlas?.type === 'lesson');
		for (const page of allLessonPages) {
			const compRefs = page.fm.atlas?.competencies ?? [];
			for (const ref of compRefs) {
				const refId = typeof ref === 'string' ? ref : ref.id;
				const pages = pagesByCompetency.get(refId) ?? [];
				const status = classifyCompetency(pages);
				assert.notEqual(
					status.type,
					'planned',
					`Lesson ${page.file} references competency ${refId} which was classified as planned`,
				);
			}
		}
	});
});
