import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';
import { addActivityEvidence, clearActivityEvidence, exportActivityEvidence, getActivityEvidence, importActivityEvidence, removeActivityEvidence, watchActivityEvidence, type EvidenceCatalog } from '../src/activity-evidence.ts';

const KEY = 'atlas.activity-evidence.v1';
const catalog: EvidenceCatalog = {
	'foundations.networking.basics': {
		'/practices/network-diagnostics/': { title: 'Network diagnostics', criteria: ['Explain DNS failure', 'Inspect subnet membership'] },
	},
};

class MemoryStorage {
	data = new Map<string, string>();
	getItem(key: string) { return this.data.get(key) ?? null; }
	setItem(key: string, value: string) { this.data.set(key, value); }
	removeItem(key: string) { this.data.delete(key); }
}
let storage: MemoryStorage;
beforeEach(() => {
	storage = new MemoryStorage();
	Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
	Object.defineProperty(globalThis, 'window', { value: new EventTarget(), configurable: true });
});

describe('activity evidence', () => {
	test('records a learner-reported activity with bounded criteria and public artifact', () => {
		const result = addActivityEvidence({ competencyId: 'foundations.networking.basics', activityPath: '/practices/network-diagnostics/', criteria: ['Inspect subnet membership', 'Explain DNS failure', 'Inspect subnet membership'], note: 'Checked DNS and CIDR locally.', publicUrl: 'https://github.com/example/project' }, catalog);
		assert.ok(result.record);
		assert.deepEqual(result.record.criteria, ['Inspect subnet membership', 'Explain DNS failure']);
		assert.equal(result.record.provenance, 'learner-reported');
		assert.equal(getActivityEvidence().length, 1);
	});
	test('rejects unknown activity mappings and private or credential-bearing URLs', () => {
		const base = { competencyId: 'foundations.networking.basics', criteria: [], note: '', publicUrl: '' };
		assert.match(addActivityEvidence({ ...base, activityPath: '/unknown/' }, catalog).error ?? '', /Choose a practical activity/);
		assert.match(addActivityEvidence({ ...base, activityPath: '/practices/network-diagnostics/', publicUrl: 'https://10.0.0.2/private' }, catalog).error ?? '', /private|AWS/i);
		assert.match(addActivityEvidence({ ...base, activityPath: '/practices/network-diagnostics/', publicUrl: 'https://user:secret@example.com' }, catalog).error ?? '', /credentials/i);
	});
	test('export and import validate current catalog mappings and skip duplicates', () => {
		addActivityEvidence({ competencyId: 'foundations.networking.basics', activityPath: '/practices/network-diagnostics/', criteria: ['Explain DNS failure'], note: 'Done', publicUrl: '' }, catalog);
		const backup = exportActivityEvidence();
		clearActivityEvidence();
		assert.deepEqual(importActivityEvidence(backup, catalog), { imported: 1, ignored: 0, error: '' });
		assert.deepEqual(importActivityEvidence(backup, catalog), { imported: 0, ignored: 1, error: '' });
		const invalid = JSON.parse(backup) as { evidence: { competencyId: string }[] };
		invalid.evidence[0].competencyId = 'unknown';
		assert.deepEqual(importActivityEvidence(JSON.stringify({ format: 'container-atlas-activity-evidence', version: 1, evidence: invalid.evidence }), catalog), { imported: 0, ignored: 1, error: '' });
	});
	test('remove and clear delete records', () => {
		const result = addActivityEvidence({ competencyId: 'foundations.networking.basics', activityPath: '/practices/network-diagnostics/', criteria: [], note: '', publicUrl: '' }, catalog);
		assert.ok(result.record);
		assert.equal(removeActivityEvidence(result.record.id), true);
		assert.equal(getActivityEvidence().length, 0);
		addActivityEvidence({ competencyId: 'foundations.networking.basics', activityPath: '/practices/network-diagnostics/', criteria: [], note: '', publicUrl: '' }, catalog);
		assert.equal(clearActivityEvidence(), true);
		assert.equal(storage.getItem(KEY), null);
	});
	test('watcher observes local and cross-tab evidence changes', () => {
		let calls = 0;
		watchActivityEvidence(() => calls++);
		assert.equal(calls, 1);
		addActivityEvidence({ competencyId: 'foundations.networking.basics', activityPath: '/practices/network-diagnostics/', criteria: [], note: '', publicUrl: '' }, catalog);
		assert.equal(calls, 2);
		const event = new Event('storage');
		Object.defineProperty(event, 'key', { value: KEY });
		window.dispatchEvent(event);
		assert.equal(calls, 3);
	});
});
