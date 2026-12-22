import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { validateContributionForm } from './contribution-form-validation.mjs';

const TEMPLATES_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../.github/ISSUE_TEMPLATE');

test('incident and lab proposal forms retain their required review questions', async () => {
	for (const fileName of ['incident-submission.yml', 'lab-submission.yml']) {
		const form = parse(await readFile(resolve(TEMPLATES_DIR, fileName), 'utf8'));
		assert.deepEqual(validateContributionForm(fileName, form), [], fileName);
	}
});

test('general contribution proposals cover the supported contribution pathways and review inputs', async () => {
	const form = parse(await readFile(resolve(TEMPLATES_DIR, 'contribution-proposal.yml'), 'utf8'));
	assert.deepEqual(validateContributionForm('contribution-proposal.yml', form), []);
	const contributionType = form.body.find((field) => field.id === 'contribution_type');
	assert.deepEqual(contributionType.attributes.options, [
		'Documentation or reference correction',
		'Learning path or curriculum',
		'Competency map',
		'Container Atlas Forge scenario',
		'Tests or quality automation',
		'Bug fix',
		'Infrastructure or CI automation',
		'Other focused improvement',
	]);
	const withoutSecurity = { ...form, body: form.body.filter((field) => field.id !== 'security_cost') };
	assert.ok(validateContributionForm('contribution-proposal.yml', withoutSecurity).some((error) => error.includes('security_cost')));
});

test('incident proposals require evidence, root cause, remediation, and reproduction questions', () => {
	const body = ['title', 'environment', 'symptoms', 'evidence', 'root_cause', 'remediation', 'reproduction', 'sources']
		.map((id) => ({ id, type: 'textarea', validations: { required: true } }));
	assert.deepEqual(validateContributionForm('incident-submission.yml', { body }), []);
	const errors = validateContributionForm('incident-submission.yml', { body: body.filter((field) => field.id !== 'evidence') });
	assert.ok(errors.some((error) => error.includes('evidence')));
});

test('lab proposals require cost, safety, reproducibility, validation, and cleanup details', () => {
	const required = [
		'title', 'lab_type', 'learning_objectives', 'competencies', 'prerequisites', 'environment', 'cost',
		'permissions_resources', 'setup', 'challenge', 'validation', 'cleanup', 'troubleshooting', 'evidence', 'sources', 'safety_and_license',
	];
	const body = required.map((id) => id === 'safety_and_license'
		? { id, type: 'checkboxes', attributes: { options: [{ required: true }] } }
		: { id, type: 'textarea', validations: { required: true } });
	assert.deepEqual(validateContributionForm('lab-submission.yml', { body }), []);
	const errors = validateContributionForm('lab-submission.yml', { body: body.filter((field) => field.id !== 'cost') });
	assert.ok(errors.some((error) => error.includes('cost')));
});

test('lab safety and license confirmations cannot be optional', () => {
	const body = [
		{ id: 'safety_and_license', type: 'checkboxes', attributes: { options: [{ required: true }, { required: false }] } },
	];
	const errors = validateContributionForm('lab-submission.yml', { body });
	assert.ok(errors.some((error) => error.includes('safety_and_license')));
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

test('proposal forms and PR template point to a consistent issue review lifecycle', async () => {
	const workflow = await readFile(resolve(TEMPLATES_DIR, '../../docs/community/contribution-review.md'), 'utf8');
	for (const state of ['Needs triage', 'Needs information', 'Accepted for a focused PR', 'Declined', 'Withdrawn or superseded']) {
		assert.ok(workflow.includes(state), `workflow includes ${state}`);
	}
	assert.match(workflow, /Use `Closes #<issue>` only when the PR implements the agreed scope/);
	assert.match(workflow, /does not authorize billable AWS resources/);
	for (const fileName of ['incident-submission.yml', 'lab-submission.yml', 'contribution-proposal.yml']) {
		const form = await readFile(resolve(TEMPLATES_DIR, fileName), 'utf8');
		assert.match(form, /docs\/community\/contribution-review\.md/, fileName);
		assert.match(form, /accepted for a focused PR/, fileName);
	}
	const template = await readFile(resolve(TEMPLATES_DIR, '../pull_request_template.md'), 'utf8');
	assert.match(template, /docs\/community\/contribution-review\.md/);
	assert.match(template, /only when the PR implements the proposal's agreed scope and acceptance criteria/);
});
