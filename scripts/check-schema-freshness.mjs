#!/usr/bin/env node
import { appendFile, readFile } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compareUpstreamSchema, fetchUpstreamSchema, sha256, validateSchemaSource } from './schema-freshness-core.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const INVENTORY = resolve(ROOT, 'content/kubernetes-custom-resource-schemas.json');
const validateOnly = process.argv.includes('--validate-only');
const manifest = JSON.parse(await readFile(INVENTORY, 'utf8'));
const records = (manifest.resources ?? []).filter((resource) => resource.validation === 'schema');
const errors = [];

for (const [index, record] of records.entries()) {
	const label = `content/kubernetes-custom-resource-schemas.json: resources[${index}] (${record.api_version}/${record.kind})`;
	for (const error of validateSchemaSource(record.source)) errors.push(`${label}: ${error}.`);
	if (typeof record.schema !== 'string' || !record.schema.startsWith('schemas/kubernetes/')) {
		errors.push(`${label}: schema must be under schemas/kubernetes/.`);
		continue;
	}
	const schemaPath = resolve(ROOT, record.schema);
	const schemaRelativePath = relative(ROOT, schemaPath);
	if (schemaRelativePath.startsWith('..') || isAbsolute(schemaRelativePath)) {
		errors.push(`${label}: schema path must remain inside the repository.`);
		continue;
	}
	try {
		const bytes = await readFile(schemaPath);
		JSON.parse(bytes.toString('utf8'));
		if (record.source?.sha256 && sha256(bytes) !== record.source.sha256) {
			errors.push(`${label}: local schema checksum does not match the pinned checksum.`);
		}
	} catch (error) {
		errors.push(`${label}: could not read or parse ${record.schema}: ${error.message}.`);
	}
}

if (errors.length) {
	for (const error of errors) console.error(`error: ${error}`);
	process.exit(1);
}

const results = [];
if (!validateOnly) {
	for (const record of records) {
		try {
			const upstream = await fetchUpstreamSchema(record.source);
			results.push({ record, ...compareUpstreamSchema(record, upstream) });
		} catch (error) {
			results.push({ record, status: 'error', detail: error.message });
			errors.push(`${record.kind} (${record.source.repository}/${record.source.path}): ${error.message}`);
		}
	}
}

console.log(`Validated ${records.length} vendored Kubernetes schema watch(es)${validateOnly ? ' (offline)' : ''}.`);
for (const result of results) {
	const { record } = result;
	const label = `${record.kind} (${record.api_version})`;
	if (result.status === 'review') {
		const message = `${label}: ${result.detail}. Review compatibility before updating the vendored schema; trust status was not changed.`;
		console.warn(`review: ${message}`);
		console.log(`::warning title=Schema review recommended::${message}`);
	} else if (result.status === 'error') {
		console.error(`error: ${label}: ${result.detail}`);
	} else {
		console.log(`current: ${label}: ${result.detail}`);
	}
}

if (process.env.GITHUB_STEP_SUMMARY && !validateOnly && results.length) {
	const sanitize = (value) => String(value).replace(/[\r\n|]+/g, ' ').trim();
	await appendFile(process.env.GITHUB_STEP_SUMMARY, [
		'## Vendored Kubernetes schema freshness',
		'',
		'Upstream differences are review signals only. This check never updates schemas or content trust status.',
		'',
		'| Resource | Pinned commit | Upstream comparison | Result |',
		'| --- | --- | --- | --- |',
		...results.map(({ record, status, detail }) => `| ${record.kind} (${record.api_version}) | ${record.source.commit.slice(0, 12)} | ${sanitize(detail)} | ${status === 'current' ? 'Current' : status === 'review' ? 'Review recommended' : 'Check failed'} |`),
		'',
	].join('\n'));
}

if (errors.length) process.exit(1);
