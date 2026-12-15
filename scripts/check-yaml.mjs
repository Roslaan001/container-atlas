#!/usr/bin/env node
// Parse YAML configuration that has a more specific validator elsewhere only when
// its format warrants it: GitHub issue forms and Docker Compose lab definitions.
// Community submission forms also enforce the review-critical question IDs and requiredness.
// CloudFormation and Kubernetes manifests are checked by cfn-lint and Kubeconform.
import { readdir, readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { parseDocument } from 'yaml';
import { validateContributionForm } from './contribution-form-validation.mjs';

const roots = ['.github/ISSUE_TEMPLATE', 'labs'];
const files = [];

async function walk(directory) {
	for (const entry of await readdir(directory, { withFileTypes: true })) {
		const path = join(directory, entry.name);
		if (entry.isDirectory()) await walk(path);
		else if (
			(directory === '.github/ISSUE_TEMPLATE' && /\.ya?ml$/i.test(entry.name)) ||
			entry.name === 'compose.yaml' || entry.name === 'compose.yml'
		) files.push(path);
	}
}

for (const root of roots) await walk(root);
const errors = [];
for (const file of files.sort()) {
	const document = parseDocument(await readFile(file, 'utf8'), { uniqueKeys: true });
	for (const error of document.errors) errors.push(`${file}: ${error.message}`);
	if (document.errors.length) continue;
	const data = document.toJS();
	if (file.startsWith('.github/ISSUE_TEMPLATE/') && !file.endsWith('/config.yml')) {
		if (typeof data?.name !== 'string' || typeof data?.description !== 'string' || !Array.isArray(data?.body)) {
			errors.push(`${file}: issue forms need name, description and body fields.`);
			continue;
		}
		const ids = data.body.flatMap((field) => field?.id ? [field.id] : []);
		if (new Set(ids).size !== ids.length) errors.push(`${file}: issue form field IDs must be unique.`);
		if (data.body.some((field) => field?.type !== 'markdown' && typeof field?.id !== 'string')) {
			errors.push(`${file}: every input field needs a stable ID.`);
		}
		for (const error of validateContributionForm(basename(file), data)) {
			errors.push(`${file}: ${error}.`);
		}
	}
	if (/\/compose\.ya?ml$/i.test(file) && (!data?.services || typeof data.services !== 'object' || Array.isArray(data.services))) {
		errors.push(`${file}: Docker Compose needs a services mapping.`);
	}
}

for (const error of errors) console.error(`error: ${error}`);
console.log(`${files.length} YAML file(s) checked; ${errors.length} error(s)`);
process.exit(errors.length ? 1 : 0);
