#!/usr/bin/env node
import { appendFile, readFile, stat } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { compareReleaseVersions, fetchLatestRelease, validateVersionWatch } from './version-watch-core.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DOCS_ROOT = resolve(ROOT, 'content');
const MANIFEST = resolve(ROOT, 'content/version-watches.yaml');
const validateOnly = process.argv.includes('--validate-only');

function containsWithin(parent, child) {
	const path = relative(parent, child);
	return path !== '' && !path.startsWith(`..${process.platform === 'win32' ? '\\' : '/'}`) && path !== '..' && !isAbsolute(path);
}

const errors = [];
const watches = parse(await readFile(MANIFEST, 'utf8'))?.watches;
if (!Array.isArray(watches) || watches.length === 0) {
	errors.push('content/version-watches.yaml must define a non-empty watches list');
}

const seen = new Set();
const records = [];
for (const [index, watch] of (Array.isArray(watches) ? watches : []).entries()) {
	const label = `content/version-watches.yaml: watches[${index}]`;
	const watchErrors = validateVersionWatch(watch);
	for (const error of watchErrors) errors.push(`${label}: ${error}`);
	if (watchErrors.length) continue;
	const key = `${watch.page}\0${watch.repository}`;
	if (seen.has(key)) {
		errors.push(`${label}: duplicate watch for ${watch.repository} on ${watch.page}`);
		continue;
	}
	seen.add(key);
	const pagePath = resolve(DOCS_ROOT, watch.page);
	if (!containsWithin(DOCS_ROOT, pagePath)) {
		errors.push(`${label}: page escapes content/`);
		continue;
	}
	try {
		if (!(await stat(pagePath)).isFile()) throw new Error('not a file');
	} catch {
		errors.push(`${label}: page does not exist: content/${watch.page}`);
		continue;
	}
	const pageText = await readFile(pagePath, 'utf8');
	if (!pageText.includes(`${watch.product} ${watch.tested_version}`)) {
		errors.push(`${label}: ${watch.product} ${watch.tested_version} is not mentioned on content/${watch.page}`);
	}
	records.push({ ...watch, latestVersion: null, reviewRecommended: false, error: null });
}

if (errors.length) {
	for (const error of errors) console.error(`error: ${error}`);
	process.exit(1);
}

if (!validateOnly) {
	const latestByRepository = new Map();
	for (const record of records) {
		try {
			const releaseKey = `${record.repository}\0${record.tag_prefix ?? ''}`;
			if (!latestByRepository.has(releaseKey)) {
				latestByRepository.set(releaseKey, await fetchLatestRelease(record.repository, { tagPrefix: record.tag_prefix ?? '' }));
			}
			record.latestVersion = latestByRepository.get(releaseKey);
			record.reviewRecommended = compareReleaseVersions(record.latestVersion, record.tested_version) > 0;
		} catch (error) {
			record.error = error.message;
			errors.push(`${record.product} (${record.repository}): ${error.message}`);
		}
	}
}

console.log(`Validated ${records.length} version watch(s)${validateOnly ? ' (offline)' : ''}.`);
for (const record of records) {
	if (validateOnly) {
		console.log(`- ${record.product}: ${record.tested_version} on ${record.page}`);
		continue;
	}
	if (record.error) {
		console.error(`error: ${record.product} (${record.repository}): ${record.error}`);
		continue;
	}
	if (record.reviewRecommended) {
		const message = `${record.product} on ${record.page} records ${record.tested_version}; latest stable release is ${record.latestVersion}. Review compatibility and update the page if appropriate.`;
		console.warn(`review: ${message}`);
		console.log(`::warning title=Version review recommended::${message}`);
	} else {
		console.log(`current: ${record.product} ${record.tested_version} on ${record.page} (latest stable ${record.latestVersion})`);
	}
}

if (process.env.GITHUB_STEP_SUMMARY && !validateOnly && records.length) {
	const sanitizeCell = (value) => String(value).replace(/[\r\n|]+/g, ' ').trim();
	const rows = records.map((record) =>
		`| ${record.product} | ${record.page} | ${record.tested_version} | ${record.latestVersion ?? 'unavailable'} | ${record.error ? `Check failed: ${sanitizeCell(record.error)}` : record.reviewRecommended ? 'Review recommended' : 'No newer release found'} |`,
	);
	await appendFile(process.env.GITHUB_STEP_SUMMARY, [
		'## Content version watch',
		'',
		'Newer releases are review signals only; they do not automatically change content trust status.',
		'',
		'| Product | Content page | Tested | Latest stable | Result |',
		'| --- | --- | --- | --- | --- |',
		...rows,
		'',
	].join('\n'));
}

if (errors.length) process.exit(1);
