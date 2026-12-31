import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { describe, test } from 'node:test';
import { ROOT, competencies, pages } from './helpers.ts';

type AssessmentDoc = {
	version: number;
	passing_score: number;
	prerequisites?: string[];
	competencies: string[];
	questions: { id: string; type: string; competencies?: string[]; options: { id: string }[]; correct_options: string[]; remediation?: string[] }[];
};

const assessmentsDir = join(ROOT, 'content/assessments');
const assessmentFiles = readdirSync(assessmentsDir).filter((file) => file.endsWith('.yaml')).sort();
const assessments = assessmentFiles.map((file) => ({
	file,
	data: parse(readFileSync(join(assessmentsDir, file), 'utf8')) as AssessmentDoc,
}));
const publishedDocIds = new Set(
	pages()
		.filter((page) => !page.fm.draft)
		.map((page) => page.file.replace(/\.mdx?$/, '').replace(/(^|\/)index$/, '').replace(/\/$/, '')),
);
const competencyIds = new Set(competencies().map((competency) => competency.id));

describe('knowledge assessment content contract', () => {
	test('loads at least one assessment file', () => {
		assert.ok(assessments.length > 0, 'expected at least one content/assessments/*.yaml file');
	});

	for (const { file, data: assessment } of assessments) {
		describe(file, () => {
			test('uses a positive version and a valid percentage threshold', () => {
				assert.ok(Number.isInteger(assessment.version) && assessment.version > 0);
				assert.ok(Number.isInteger(assessment.passing_score) && assessment.passing_score >= 0 && assessment.passing_score <= 100);
			});

			test('prerequisites, competencies, and remediation pages resolve to existing published content', () => {
				for (const id of assessment.prerequisites ?? []) assert.ok(publishedDocIds.has(id), `missing or draft prerequisite page ${id}`);
				for (const id of assessment.competencies) assert.ok(competencyIds.has(id), `missing competency ${id}`);
				for (const question of assessment.questions) {
					for (const id of question.remediation ?? []) assert.ok(publishedDocIds.has(id), `${question.id}: missing or draft remediation page ${id}`);
				}
			});

			test('question IDs and option IDs are unique and every answer refers to an option', () => {
				const questionIds = assessment.questions.map((question) => question.id);
				assert.equal(new Set(questionIds).size, questionIds.length);
				for (const question of assessment.questions) {
					assert.ok(question.competencies?.length, `${question.id}: map the question to its specific competency outcomes`);
					for (const id of question.competencies ?? []) {
						assert.ok(competencyIds.has(id), `${question.id}: missing competency ${id}`);
						assert.ok(assessment.competencies.includes(id), `${question.id}: competency ${id} is not listed by the assessment`);
					}
					const optionIds = question.options.map((option) => option.id);
					assert.ok(optionIds.length >= 2, `${question.id}: add answer choices`);
					assert.equal(new Set(optionIds).size, optionIds.length, `${question.id}: duplicate option ID`);
					assert.ok(question.correct_options.length > 0, `${question.id}: no correct option`);
					assert.ok(question.correct_options.every((id) => optionIds.includes(id)), `${question.id}: answer references missing option`);
					if (question.type === 'multiple-choice') assert.equal(question.correct_options.length, 1, `${question.id}: multiple-choice needs exactly one answer`);
					if (question.type === 'multiple-select') assert.ok(question.correct_options.length >= 2, `${question.id}: multiple-select needs multiple answers`);
				}
				const multipleChoice = assessment.questions.filter((question) => question.type === 'multiple-choice');
				if (multipleChoice.length >= 4) {
					const counts = new Map<number, number>();
					for (const question of multipleChoice) {
						const index = question.options.findIndex((option) => option.id === question.correct_options[0]);
						counts.set(index, (counts.get(index) ?? 0) + 1);
					}
					const maxInOneSlot = Math.max(...counts.values());
					assert.ok(
						maxInOneSlot <= Math.ceil(multipleChoice.length / 2),
						`${file}: ${maxInOneSlot} of ${multipleChoice.length} multiple-choice answers share the same option slot; vary option order`,
					);
				}
			});
		});
	}
});
