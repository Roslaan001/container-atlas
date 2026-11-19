#!/usr/bin/env node
// Checks that run without building the site:
//   1. every page in content/docs has an `atlas:` metadata block (the build enforces its shape);
//   2. every competency id referenced by a page or by another competency exists
//      (Astro only logs unknown references, it does not fail the build);
//   3. pages whose last review is older than their status's review window are reported as stale.
// Usage: node scripts/check-content.mjs [--fail-on-stale]
import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { parse } from 'yaml';

const ROOT = new URL('../content/docs/', import.meta.url).pathname;
const COMPETENCIES = new URL('../content/competencies/', import.meta.url).pathname;
// Days before a page's status should be re-checked. `null` means no automatic expiry.
const REVIEW_WINDOW_DAYS = {
	'aws-verified': 180, // AWS behaviour, consoles and defaults drift quickly
	'locally-tested': 365,
	reviewed: 365,
	draft: 180, // a draft this old is either abandoned or should be reviewed
	'needs-revalidation': null,
};
const failOnStale = process.argv.includes('--fail-on-stale');

async function* walk(dir) {
	for (const e of await readdir(dir, { withFileTypes: true })) {
		const p = join(dir, e.name);
		if (e.isDirectory()) yield* walk(p);
		else if (/\.mdx?$/.test(e.name) && !e.name.startsWith('_')) yield p;
	}
}

const errors = [];
const stale = [];
const now = Date.now();

const competencies = [];
for (const f of (await readdir(COMPETENCIES)).filter((f) => f.endsWith('.yaml'))) {
	for (const c of parse(await readFile(join(COMPETENCIES, f), 'utf8')) ?? []) competencies.push({ ...c, file: f });
}
const known = new Set(competencies.map((c) => c.id));
for (const c of competencies) {
	for (const r of c.requires ?? []) {
		if (!known.has(r)) errors.push(`content/competencies/${c.file}: "${c.id}" requires unknown competency "${r}"`);
	}
}
for await (const file of walk(ROOT)) {
	const rel = relative(process.cwd(), file);
	const m = (await readFile(file, 'utf8')).match(/^---\n([\s\S]*?)\n---/);
	const fm = m ? parse(m[1]) : null;
	if (!fm?.atlas) {
		errors.push(`${rel}: missing "atlas:" metadata block (see CONTRIBUTING.md)`);
		continue;
	}
	for (const r of fm.atlas.competencies ?? []) {
		if (!known.has(r)) errors.push(`${rel}: references unknown competency "${r}"`);
	}
	const { status, last_reviewed } = fm.atlas;
	const window = REVIEW_WINDOW_DAYS[status];
	if (!window || !last_reviewed) continue;
	const ageDays = Math.floor((now - new Date(last_reviewed).getTime()) / 86_400_000);
	if (ageDays > window) stale.push(`${rel}: "${status}" last reviewed ${ageDays} days ago (window ${window})`);
}

for (const e of errors) console.error(`error: ${e}`);
for (const s of stale) console.warn(`stale: ${s}`);
console.log(`${errors.length} error(s), ${stale.length} stale page(s)`);
process.exit(errors.length || (failOnStale && stale.length) ? 1 : 0);
