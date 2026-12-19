import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { validateContributionForm } from './contribution-form-validation.mjs';

const TEMPLATES_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../.github/ISSUE_TEMPLATE');

test('all repository lab, incident, and content proposal forms retain required review questions', async () => {
	for (const fileName of ['lab-submission.yml', 'incident-submission.yml', 'propose-content.yml']) {
		const form = parse(await readFile(resolve(TEMPLATES_DIR, fileName), 'utf8'));
		assert.deepEqual(validateContributionForm(fileName, form), [], fileName);
	}
});

test('lab proposals require cost, security, evidence, and validation questions', () => {
	const body = ['title', 'problem', 'environment', 'outline', 'validation', 'cost', 'security', 'evidence']
		.map((id) => ({ id, type: 'textarea', validations: { required: true } }));
	assert.deepEqual(validateContributionForm('lab-submission.yml', { body }), []);
	const weakened = body.filter((field) => field.id !== 'cost').map((field) =>
		field.id === 'security' ? { ...field, validations: { required: false } } : field,
	);
	assert.deepEqual(validateContributionForm('lab-submission.yml', { body: weakened }), [
		'missing required question "cost"',
		'question "security" must be required',
	]);
});

test('incident proposals require evidence, root cause, remediation, and reproduction questions', () => {
	const body = ['title', 'environment', 'symptoms', 'evidence', 'root_cause', 'remediation', 'reproduction', 'sources']
		.map((id) => ({ id, type: 'textarea', validations: { required: true } }));
	assert.deepEqual(validateContributionForm('incident-submission.yml', { body }), []);
	const errors = validateContributionForm('incident-submission.yml', { body: body.filter((field) => field.id !== 'evidence') });
	assert.ok(errors.some((error) => error.includes('evidence')));
});

test('proposal confirmation checkboxes must each be required', () => {
	const form = {
		body: [
			{ id: 'kind', type: 'dropdown', validations: { required: true } },
			{ id: 'outcome', type: 'textarea', validations: { required: true } },
			{ id: 'evidence', type: 'textarea', validations: { required: true } },
			{ id: 'checks', type: 'checkboxes', attributes: { options: [{ required: true }, { required: false }] } },
		],
	};
	assert.deepEqual(validateContributionForm('propose-content.yml', form), ['question "checks" must require every confirmation checkbox']);
});

test('unrelated issue forms are not subject to submission-specific requirements', () => {
	assert.deepEqual(validateContributionForm('problem-with-page.yml', { body: [] }), []);
});

test('pull request template keeps the contributor and maintainer review gates visible', async () => {
	const template = await readFile(resolve(TEMPLATES_DIR, '../pull_request_template.md'), 'utf8');
	assert.match(template, /npm run check:examples/);
	assert.match(template, /## Maintainer review checklist/);
	for (const requirement of [
		/agreed proposal and has clear acceptance criteria/i,
		/version assumptions.*primary sources/i,
		/evidence is traceable to the stated environment/i,
		/resource inventory, cost, setup, validation, cleanup/i,
		/CI lint results are not treated as a local or AWS run/i,
		/reviewer is independent of the page authors/i,
	]) assert.match(template, requirement);
});
