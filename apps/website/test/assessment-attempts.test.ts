import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';
import {
	ASSESSMENT_STORAGE_KEY,
	MAX_STORED_ATTEMPTS,
	clearAttempts,
	getAttempts,
	gradeAssessment,
	recordAttempt,
	watchAttempts,
	type KnowledgeAssessment,
} from '../src/assessment-attempts.ts';
import { get as getCompetencyProgress, set as setCompetencyProgress } from '../src/progress.ts';

class MemoryStorage {
	data = new Map<string, string>();
	getItem(key: string) { return this.data.get(key) ?? null; }
	setItem(key: string, value: string) { this.data.set(key, String(value)); }
	removeItem(key: string) { this.data.delete(key); }
}

const assessment: KnowledgeAssessment = {
	id: 'ecs-iam-roles',
	version: 2,
	passing_score: 75,
	questions: [
		{
			id: 'execution-role',
			type: 'multiple-choice',
			options: [{ id: 'execution', text: 'Execution role' }, { id: 'task', text: 'Task role' }],
			correct_options: ['execution'],
			explanation: 'The execution role is used by the ECS agent.',
		},
		{
			id: 'split-role',
			type: 'multiple-select',
			options: [{ id: 'trust', text: 'Trust policy' }, { id: 'permissions', text: 'Permissions' }, { id: 'port', text: 'Container port' }],
			correct_options: ['trust', 'permissions'],
			explanation: 'Both the trust policy and permissions must allow the startup action.',
		},
	],
};

let storage: MemoryStorage;
function installStorage(value: unknown) {
	Object.defineProperty(globalThis, 'localStorage', { value, configurable: true, writable: true });
}

beforeEach(() => {
	storage = new MemoryStorage();
	installStorage(storage);
	Object.defineProperty(globalThis, 'window', { value: new EventTarget(), configurable: true, writable: true });
});

describe('knowledge assessment grading', () => {
	test('grades single and multiple select questions and applies the passing threshold', () => {
		const grade = gradeAssessment(assessment, {
			'execution-role': ['execution'],
			'split-role': ['trust', 'permissions'],
		});
		assert.equal(grade.score, 100);
		assert.equal(grade.passed, true);
		assert.equal(grade.correctCount, 2);
		assert.deepEqual(grade.results.map((result) => result.correct), [true, true]);
	});

	test('multiple select requires the exact set and the score remains only a knowledge result', () => {
		const grade = gradeAssessment(assessment, {
			'execution-role': ['execution'],
			'split-role': ['trust', 'permissions', 'port'],
		});
		assert.equal(grade.score, 50);
		assert.equal(grade.passed, false);
		assert.deepEqual(grade.results[1].correctOptions, ['trust', 'permissions']);
	});

	test('unknown and repeated options do not increase the score', () => {
		const grade = gradeAssessment(assessment, {
			'execution-role': ['task', 'task', 'unknown'],
			'split-role': ['trust', 'trust'],
		});
		assert.equal(grade.correctCount, 0);
		assert.deepEqual(grade.results[0].selectedOptions, ['task']);
	});
});

describe('local attempt history', () => {
	test('stores versioned score summaries without retaining selected answers', () => {
		const grade = gradeAssessment(assessment, { 'execution-role': ['execution'], 'split-role': ['trust', 'permissions'] });
		assert.equal(recordAttempt(assessment, grade, new Date('2026-12-13T10:00:00.000Z')), true);
		const saved = storage.getItem(ASSESSMENT_STORAGE_KEY)!;
		assert.deepEqual(JSON.parse(saved), {
			format: 'container-atlas-assessment-attempts',
			version: 1,
			attempts: [{ assessmentId: 'ecs-iam-roles', version: 2, submittedAt: '2026-12-13T10:00:00.000Z', score: 100, passed: true, correctCount: 2, questionCount: 2 }],
		});
		assert.equal(JSON.stringify(getAttempts()).includes('execution'), false);
	});

	test('history is separated by assessment and can be cleared without changing competency progress', () => {
		const grade = gradeAssessment(assessment, { 'execution-role': ['execution'], 'split-role': ['trust', 'permissions'] });
		setCompetencyProgress('ecs.security.iam-roles', 'learning');
		recordAttempt(assessment, grade);
		assert.equal(getCompetencyProgress('ecs.security.iam-roles'), 'learning');
		assert.equal(getAttempts('another-assessment').length, 0);
		assert.equal(clearAttempts(assessment.id), true);
		assert.equal(getAttempts().length, 0);
		assert.equal(getCompetencyProgress('ecs.security.iam-roles'), 'learning');
	});

	test('history watchers update for this-tab changes and matching cross-tab storage events', () => {
		let calls = 0;
		watchAttempts(() => calls++);
		assert.equal(calls, 1);
		const grade = gradeAssessment(assessment, { 'execution-role': ['execution'], 'split-role': ['trust', 'permissions'] });
		recordAttempt(assessment, grade);
		assert.equal(calls, 2);
		const matching = new Event('storage');
		Object.defineProperty(matching, 'key', { value: ASSESSMENT_STORAGE_KEY });
		window.dispatchEvent(matching);
		assert.equal(calls, 3);
		const unrelated = new Event('storage');
		Object.defineProperty(unrelated, 'key', { value: 'another.key' });
		window.dispatchEvent(unrelated);
		assert.equal(calls, 3);
	});

	test('caps retained history to the newest 100 attempts', () => {
		const grade = gradeAssessment(assessment, { 'execution-role': ['execution'], 'split-role': ['trust', 'permissions'] });
		for (let index = 0; index < MAX_STORED_ATTEMPTS + 5; index++) {
			recordAttempt(assessment, grade, new Date(Date.UTC(2026, 0, 1, 0, 0, index)));
		}
		assert.equal(getAttempts().length, MAX_STORED_ATTEMPTS);
	});

	test('ignores corrupt, unsupported and malformed stored data', () => {
		storage.setItem(ASSESSMENT_STORAGE_KEY, '{broken');
		assert.deepEqual(getAttempts(), []);
		storage.setItem(ASSESSMENT_STORAGE_KEY, JSON.stringify({ format: 'wrong', version: 1, attempts: [] }));
		assert.deepEqual(getAttempts(), []);
		storage.setItem(ASSESSMENT_STORAGE_KEY, JSON.stringify({ format: 'container-atlas-assessment-attempts', version: 1, attempts: [{ score: 200 }] }));
		assert.deepEqual(getAttempts(), []);
	});

	test('storage failures do not throw and are reported to the caller', () => {
		installStorage({ getItem() { throw new DOMException('blocked', 'SecurityError'); }, setItem() { throw new DOMException('blocked', 'SecurityError'); } });
		const grade = gradeAssessment(assessment, { 'execution-role': ['execution'], 'split-role': ['trust', 'permissions'] });
		assert.deepEqual(getAttempts(), []);
		assert.equal(recordAttempt(assessment, grade), false);
		assert.equal(clearAttempts(), false);
	});
});
