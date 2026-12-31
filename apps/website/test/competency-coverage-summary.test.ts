import assert from 'node:assert/strict';
import test from 'node:test';
import { summarizeCompetencyCoverage } from '../src/competency-coverage-summary.ts';

test('counts category availability independently and allows competencies to overlap', () => {
	const summary = summarizeCompetencyCoverage({
		competencyIds: ['a', 'b', 'c'],
		documents: [
			{ id: 'lesson-a', type: 'lesson', status: 'draft', competencyIds: ['a', 'a'] },
			{ id: 'lesson-b', type: 'lesson', status: 'aws-verified', competencyIds: ['b'] },
			{ id: 'lab-a', type: 'lab', competencyIds: ['a'] },
			{ id: 'incident-b', type: 'incident', competencyIds: ['b', 'missing'] },
			{ id: 'practice-c', type: 'practice', competencyIds: ['c'] },
		],
		assessments: [{ id: 'knowledge-1', competencyIds: ['a', 'c'] }],
		forgeScenarios: [{ id: 'scenario-1', competencyIds: ['a', 'b'] }, { id: 'scenario-2', competencyIds: ['b'] }],
	});

	assert.deepEqual(summary, {
		lessons: { competencyCount: 2, pageCount: 2 },
		labs: { competencyCount: 1, pageCount: 1 },
		incidents: { competencyCount: 1, pageCount: 1 },
		practices: { competencyCount: 1, pageCount: 1 },
		assessments: { competencyCount: 2, pageCount: 1 },
		forgeScenarios: { competencyCount: 2, pageCount: 2 },
	});
});

test('does not treat editorial status as availability or verification evidence', () => {
	const summary = summarizeCompetencyCoverage({
		competencyIds: ['a', 'b'],
		documents: [
			{ id: 'visible-draft', type: 'lesson', status: 'draft', competencyIds: ['a'] },
			{ id: 'verified', type: 'lesson', status: 'aws-verified', competencyIds: ['b'] },
		],
		assessments: [],
		forgeScenarios: [],
	});

	assert.deepEqual(summary.lessons, { competencyCount: 2, pageCount: 2 });
});
