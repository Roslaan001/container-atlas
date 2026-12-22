import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CONTRIBUTOR_WORK_KINDS, presentContributorWork, sortContributorRows } from '../src/contributor-work.ts';

test('accepted non-page contributions have clear category labels and traceable evidence links', () => {
	assert.deepEqual(CONTRIBUTOR_WORK_KINDS, ['forge-scenario', 'testing', 'infrastructure', 'community', 'engineering']);
	const item = presentContributorWork({
		kind: 'testing',
		summary: 'Added coverage for guarded lab cleanup',
		evidence_url: 'https://github.com/Roslaan001/container-atlas/pull/42',
	});
	assert.equal(item.label, 'Testing');
	assert.equal(item.summary, 'Added coverage for guarded lab cleanup');
	assert.equal(item.evidence_url, 'https://github.com/Roslaan001/container-atlas/pull/42');
});

test('contributors are listed alphabetically rather than ranked by page or review counts', () => {
	const rows = sortContributorRows([
		{ person: { name: 'Zoe' }, written: 100, reviewed: 100 },
		{ person: { name: 'Ada' }, written: 0, reviewed: 0 },
	]);
	assert.deepEqual(rows.map((row) => row.person.name), ['Ada', 'Zoe']);
});
