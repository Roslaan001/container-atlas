import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { clearForgeAttempts, readForgeAttempts, recordForgeAttempt } from '../src/forge-attempts.ts';

function memoryStorage() {
	const values = new Map<string, string>();
	return {
		getItem: (key: string) => values.get(key) ?? null,
		setItem: (key: string, value: string) => { values.set(key, value); },
		removeItem: (key: string) => { values.delete(key); },
	};
}

const sample = (index = 1) => ({
	scenarioId: 'k8s-crashloop' as const,
	scenarioVersion: 1,
	submittedAt: `2026-12-14T10:00:${String(index % 60).padStart(2, '0')}.000Z`,
	score: 85,
	competencyIds: ['eks.diagnose.crashloop'],
});

describe('Forge attempt history', () => {
	test('stores only a bounded summary and can be cleared', () => {
		const storage = memoryStorage();
		assert.equal(recordForgeAttempt(sample(), storage), true);
		assert.deepEqual(readForgeAttempts(storage), [sample()]);
		clearForgeAttempts(storage);
		assert.deepEqual(readForgeAttempts(storage), []);
	});
	test('rejects invalid attempts and malformed stored data safely', () => {
		const storage = memoryStorage();
		assert.equal(recordForgeAttempt({ ...sample(), score: 101 }, storage), false);
		storage.setItem('container-atlas-forge-attempts-v1', '{bad');
		assert.deepEqual(readForgeAttempts(storage), []);
	});
	test('retains at most the latest one hundred records', () => {
		const storage = memoryStorage();
		for (let index = 0; index < 105; index++) recordForgeAttempt(sample(index), storage);
		assert.equal(readForgeAttempts(storage).length, 100);
	});
});
