import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { describe, test } from 'node:test';
import { ROOT, competencies, pages } from './helpers.ts';

const assessmentPath = join(ROOT, 'content/assessments/ecs-iam-roles.yaml');
const assessment = parse(readFileSync(assessmentPath, 'utf8')) as {
	version: number;
	passing_score: number;
	prerequisites: string[];
	competencies: string[];
	questions: { id: string; type: string; options: { id: string }[]; correct_options: string[]; remediation: string[] }[];
};
const docIds = new Set(pages().map((page) => page.file.replace(/\.mdx?$/, '').replace(/(^|\/)index$/, '').replace(/\/$/, '')));
const competencyIds = new Set(competencies().map((competency) => competency.id));

describe('knowledge assessment content contract', () => {
	test('uses a positive version and a valid percentage threshold', () => {
		assert.ok(Number.isInteger(assessment.version) && assessment.version > 0);
		assert.ok(Number.isInteger(assessment.passing_score) && assessment.passing_score >= 0 && assessment.passing_score <= 100);
	});

	test('prerequisites, competencies, and remediation pages resolve to existing content', () => {
		for (const id of assessment.prerequisites) assert.ok(docIds.has(id), `missing prerequisite page ${id}`);
		for (const id of assessment.competencies) assert.ok(competencyIds.has(id), `missing competency ${id}`);
		for (const question of assessment.questions) {
			for (const id of question.remediation) assert.ok(docIds.has(id), `${question.id}: missing remediation page ${id}`);
		}
	});

	test('question IDs and option IDs are unique and every answer refers to an option', () => {
		const questionIds = assessment.questions.map((question) => question.id);
		assert.equal(new Set(questionIds).size, questionIds.length);
		for (const question of assessment.questions) {
			const optionIds = question.options.map((option) => option.id);
			assert.ok(optionIds.length >= 2, `${question.id}: add answer choices`);
			assert.equal(new Set(optionIds).size, optionIds.length, `${question.id}: duplicate option ID`);
			assert.ok(question.correct_options.length > 0, `${question.id}: no correct option`);
			assert.ok(question.correct_options.every((id) => optionIds.includes(id)), `${question.id}: answer references missing option`);
			if (question.type === 'multiple-choice') assert.equal(question.correct_options.length, 1, `${question.id}: multiple-choice needs exactly one answer`);
			if (question.type === 'multiple-select') assert.ok(question.correct_options.length >= 2, `${question.id}: multiple-select needs multiple answers`);
		}
	});
});
