#!/usr/bin/env node
// Checks that run without building the site:
//   1. every page in content/docs has an `atlas:` metadata block (the build enforces its shape);
//   2. every competency id referenced by a page or by another competency exists
//      (Astro only logs unknown references, it does not fail the build);
//   3. pages whose last review is older than their status's review window are reported as stale;
//   4. every published lesson, lab, incident and practice is linked from its section's overview page,
//      so a new page can't be published without readers being able to find it. (The Incident Library
//      and the Labs page are generated from frontmatter, so they need no check.)
//   5. images: every image has alt text, is stored next to the page (no hotlinking, no absolute
//      paths, which skip optimisation), exists, is a supported format within the size limit, and
//      every image file in content/docs is used by a page. See "Images" in CONTRIBUTING.md.
//   6. credit: everyone named in reviewed_by or verified_by is in content/contributors.yaml,
//      and the registry holds no email addresses.
//   7. no page claims a service has no lab while one is published (lab availability is derived, not written).
// Usage: node scripts/check-content.mjs [--fail-on-stale]
import { readdir, readFile, stat } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { parse } from 'yaml';
import { overdueReview } from '../apps/website/src/content-freshness.ts';
import { SERVICE_MENTION, SERVICE_OF_SECTION } from '../apps/website/src/lab-services.ts';
import { hasUnmappedAuthor, isSoleMaintainerReview, reviewersWhoAuthoredPage } from './content-review-validation.mjs';

// ATLAS_DOCS_DIR points the checks at another copy of content/docs (the regression tests use it).
const ROOT = process.env.ATLAS_DOCS_DIR ? resolve(process.env.ATLAS_DOCS_DIR) + '/' : new URL('../content/docs/', import.meta.url).pathname;
const COMPETENCIES = new URL('../content/competencies/', import.meta.url).pathname;
const REPO = new URL('../', import.meta.url).pathname;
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
const fixtureDocs = process.env.ATLAS_DOCS_DIR !== undefined;
if (!fixtureDocs) {
	try {
		if (execFileSync('git', ['rev-parse', '--is-shallow-repository'], { encoding: 'utf8' }).trim() === 'true') {
			errors.push('independent reviewer validation requires full Git history; fetch the complete repository history');
		}
	} catch {
		errors.push('independent reviewer validation requires an accessible Git repository');
	}
}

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
	const { status, last_reviewed, execution_evidence = [] } = fm.atlas;
	for (const item of Array.isArray(execution_evidence) ? execution_evidence : []) {
		const path = item?.path;
		if (typeof path !== 'string' || !/^(?:evidence|labs)\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(path)) {
			errors.push(`${rel}: execution_evidence must point to a recorded file under evidence/ or labs/`);
			continue;
		}
		const record = await stat(join(REPO, path)).catch(() => null);
		if (!record?.isFile() || record.size === 0) errors.push(`${rel}: execution_evidence file is missing or empty: ${path}`);
		if (!item.date || !Number.isFinite(new Date(item.date).getTime())) errors.push(`${rel}: execution_evidence needs a valid run date for ${path}`);
	}
	const age = last_reviewed && overdueReview(status, new Date(last_reviewed), now);
	if (age) stale.push(`${rel}: "${status}" last reviewed ${age.days} days ago (window ${age.window})`);
}

// 4. Section overviews link every page in their section.
for (const e of await readdir(ROOT, { withFileTypes: true })) {
	if (!e.isDirectory() || e.name === 'incidents') continue;
	const dir = join(ROOT, e.name);
	const files = (await readdir(dir)).filter((f) => /\.mdx?$/.test(f) && !f.startsWith('_'));
	const indexFile = files.find((f) => /^index\.mdx?$/.test(f));
	if (!indexFile) continue;
	const index = await readFile(join(dir, indexFile), 'utf8');
	for (const f of files) {
		if (f === indexFile) continue;
		const fm = parse((await readFile(join(dir, f), 'utf8')).match(/^---\n([\s\S]*?)\n---/)?.[1] ?? '') ?? {};
		// Draft pages are not in the production build, so they don't need a live overview link yet.
		if (fm.draft === true || fm.atlas?.type === 'meta') continue;
		const href = `/${e.name}/${f.replace(/\.mdx?$/, '')}/`;
		if (!index.includes(`](${href})`) && !index.includes(`href="${href}"`)) {
			errors.push(`content/docs/${e.name}/${indexFile}: doesn't link ${href} (every page needs a way in from its section overview)`);
		}
	}
}

// 5. Images.
const IMAGE_EXT = /\.(png|jpe?g|webp|gif|avif|svg)$/i;
const MAX_BYTES = { raster: 500 * 1024, svg: 200 * 1024 };
async function* allFiles(dir) {
	for (const e of await readdir(dir, { withFileTypes: true })) {
		const p = join(dir, e.name);
		if (e.isDirectory()) yield* allFiles(p);
		else yield p;
	}
}
const usedImages = new Set();
for await (const file of walk(ROOT)) {
	const rel = relative(process.cwd(), file);
	// Ignore code blocks: commands and examples may contain image syntax.
	const text = (await readFile(file, 'utf8')).replace(/```[\s\S]*?```/g, '');
	const images = [
		...[...text.matchAll(/!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)].map((m) => ({ alt: m[1], src: m[2] })),
		...[...text.matchAll(/<img\b[^>]*>/gi)].map((m) => ({
			alt: m[0].match(/\balt=["']([^"']*)["']/i)?.[1] ?? '',
			src: m[0].match(/\bsrc=["']([^"']+)["']/i)?.[1] ?? '',
		})),
	];
	for (const { alt, src } of images) {
		const where = `${rel}: image "${src}"`;
		if (!alt.trim()) errors.push(`${where} has no alt text. Describe what it shows for readers who can't see it.`);
		if (/^(https?:)?\/\//i.test(src)) {
			errors.push(`${where} is hotlinked. Save the image next to the page and use a relative path.`);
			continue;
		}
		if (src.startsWith('/')) {
			errors.push(`${where} uses an absolute path. Put it next to the page (for example ./images/name.png) so the build can optimise it.`);
			continue;
		}
		const path = resolve(dirname(file), decodeURI(src.split(/[?#]/)[0]));
		if (!IMAGE_EXT.test(path)) {
			errors.push(`${where}: use PNG, JPEG, WebP, GIF, AVIF or SVG.`);
			continue;
		}
		let size;
		try {
			size = (await stat(path)).size;
		} catch {
			errors.push(`${where} doesn't exist.`);
			continue;
		}
		usedImages.add(path);
		const svg = extname(path).toLowerCase() === '.svg';
		const max = svg ? MAX_BYTES.svg : MAX_BYTES.raster;
		if (size > max) errors.push(`${where} is ${Math.round(size / 1024)} KB; the limit is ${max / 1024} KB. Crop or compress it.`);
		if (svg && /<script\b|\son\w+\s*=/i.test(await readFile(path, 'utf8'))) errors.push(`${where} contains script. Remove it.`);
	}
}
for await (const file of allFiles(ROOT)) {
	if (IMAGE_EXT.test(file) && !usedImages.has(file)) {
		errors.push(`${relative(process.cwd(), file)}: image isn't used by any page. Delete it or reference it.`);
	}
}

// 6. Credit.
const REGISTRY = new URL('../content/contributors.yaml', import.meta.url).pathname;
const registryText = await readFile(REGISTRY, 'utf8');
if (/[\w.+-]+@[\w-]+\.[\w.]+/.test(registryText.replace(/^\s*#.*$/gm, ''))) {
	errors.push('content/contributors.yaml: contains an email address. Credit people by GitHub login and name only.');
}
const people = parse(registryText) ?? [];
const byLogin = new Map(people.map((p) => [String(p.id).toLowerCase(), p]));
const gitAuthorsCache = new Map();
function gitAuthors(file) {
	const path = relative(process.cwd(), file);
	if (gitAuthorsCache.has(path)) return gitAuthorsCache.get(path);
	let authors = [];
	try {
		authors = execFileSync('git', ['log', '--follow', '--format=%aN%x09%aE', '--', path], { encoding: 'utf8' })
			.trim()
			.split('\n')
			.filter(Boolean)
			.map((line) => {
				const [name, email = ''] = line.split('\t');
				return { name, email };
			});
	} catch {
		if (!fixtureDocs) errors.push(`${path}: could not read Git authors for independent review validation`);
	}
	gitAuthorsCache.set(path, authors);
	return authors;
}
for await (const file of walk(ROOT)) {
	const rel = relative(process.cwd(), file);
	const fm = parse((await readFile(file, 'utf8')).match(/^---\n([\s\S]*?)\n---/)?.[1] ?? '') ?? {};
	for (const login of [...(fm.atlas?.reviewed_by ?? []), ...(fm.atlas?.verified_by ?? [])]) {
		if (!byLogin.has(String(login).toLowerCase())) errors.push(`${rel}: "${login}" isn't in content/contributors.yaml`);
	}
	const reviewers = fm.atlas?.reviewed_by ?? [];
	const authors = reviewers.length ? gitAuthors(file) : [];
	const soleMaintainerReview = fm.atlas?.review_mode === 'sole-maintainer' && isSoleMaintainerReview(reviewers, people);
	if (fm.atlas?.review_mode === 'sole-maintainer' && !soleMaintainerReview) {
		errors.push(`${rel}: review_mode "sole-maintainer" requires the only registered maintainer in reviewed_by`);
	}
	if (reviewers.length && hasUnmappedAuthor(authors, people)) {
		errors.push(`${rel}: review author identities are incomplete; add each private-email author's git_names to content/contributors.yaml`);
	}
	const conflicts = reviewers.length ? reviewersWhoAuthoredPage(reviewers, authors, people) : [];
	if (!soleMaintainerReview) {
		for (const login of conflicts) {
			errors.push(`${rel}: reviewer "${login}" is also a Git author; use an independent review or the explicit sole-maintainer review mode`);
		}
	}
}

// 7. No page claims a service has no lab when it has one. Which labs exist is derived from each lab's
//    frontmatter (apps/website/src/labs.ts does the same for the Labs page and the service chooser), so a
//    hand-written "X has no labs yet" goes stale the day a lab for X is published. This catches that.
//    The section → service mapping and the service names come from apps/website/src/lab-services.ts, the same
//    module the site uses, so there is no second copy to keep in step.
const LAB_SERVICES = Object.fromEntries(Object.entries(SERVICE_OF_SECTION).map(([section, service]) => [section, SERVICE_MENTION[service]]));
const labsIn = {};
const pages = [];
for await (const file of walk(ROOT)) {
	const raw = await readFile(file, 'utf8');
	const fm = parse(raw.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? '') ?? {};
	const section = relative(ROOT, file).split('/')[0];
	if (fm.atlas?.type === 'lab' && fm.atlas.lab && !fm.draft && LAB_SERVICES[section]) (labsIn[section] ??= []).push(relative(ROOT, file));
	pages.push({ rel: relative(process.cwd(), file), text: raw.replace(/```[\s\S]*?```/g, '') });
}
for (const { rel, text } of pages) {
	// A sentence, list item or table cell that says there is no lab, or no labs yet.
	for (const sentence of text.split(/(?<=[.!?])\s+|\n|\|/)) {
		if (!/\b(no|without)\b[^.\n]{0,60}\blabs?\b|\blabs?\b[^.\n]{0,30}\b(not yet|none yet)\b/i.test(sentence)) continue;
		for (const [section, s] of Object.entries(LAB_SERVICES)) {
			if (s.re.test(sentence) && labsIn[section]) {
				errors.push(`${rel}: says ${s.name} has no lab, but it has ${labsIn[section].join(', ')}. Don't state lab availability by hand; the service chooser and Labs page derive it from the labs.`);
			}
		}
	}
}

for (const e of errors) console.error(`error: ${e}`);
for (const s of stale) console.warn(`stale: ${s}`);
console.log(`${errors.length} error(s), ${stale.length} stale page(s)`);
process.exit(errors.length || (failOnStale && stale.length) ? 1 : 0);
