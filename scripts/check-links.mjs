#!/usr/bin/env node
// Checks that every internal link in the built site points at a page or file that exists, and that every
// #fragment (on another page or the same one) points at an id that exists on that page.
// Run after `npm run build`. External links are checked by a scheduled workflow instead,
// because third-party sites make pull request checks flaky.
import { readdir, readFile, stat } from 'node:fs/promises';
import { join, relative } from 'node:path';

const DIST = new URL('../apps/website/.amplify/static/', import.meta.url).pathname;
// Dynamic same-origin API routes are served by Amplify compute, not generated as static files.
const WORKER_ROUTES = new Set(['/api/auth/login', '/api/auth/callback', '/api/auth/session', '/api/auth/logout', '/api/auth/status', '/api/progress']);

async function* walk(dir) {
	for (const e of await readdir(dir, { withFileTypes: true })) {
		const p = join(dir, e.name);
		if (e.isDirectory()) yield* walk(p);
		else if (e.name.endsWith('.html')) yield p;
	}
}
const exists = (p) => stat(p).then(() => true, () => false);
const decode = (s) => decodeURIComponent(s.replace(/&amp;/g, '&'));

// The ids on each page, read once.
const ids = new Map();
async function idsOf(file) {
	if (!ids.has(file)) ids.set(file, new Set([...(await readFile(file, 'utf8')).matchAll(/\sid="([^"]+)"/g)].map((m) => decode(m[1]))));
	return ids.get(file);
}

const broken = [];
const origin = 'https://atlas-local.invalid';
for await (const file of walk(DIST)) {
	const html = await readFile(file, 'utf8');
	const source = relative(DIST, file);
	const base = new URL('/' + source.replace(/(^|\/)index\.html$/, '$1'), origin);
	for (const [, href] of html.matchAll(/\shref="([^"]*)"/g)) {
		if (!href) continue;
		const url = URL.parse(href.replaceAll('&amp;', '&'), base);
		if (!url || url.origin !== origin) continue;
		const path = decodeURIComponent(url.pathname);
		if (WORKER_ROUTES.has(path)) continue;
		const target = join(DIST, path);
		const isFile = (await stat(target).catch(() => null))?.isFile();
		const page = isFile ? target : join(target, 'index.html');
		if (!isFile && !(await exists(page))) {
			broken.push(`${source} -> ${href}`);
			continue;
		}
		// "#" alone is "top of the page"; Starlight uses #_top for the same.
		const fragment = url.hash.slice(1);
		if (!fragment || fragment === '_top' || !page.endsWith('.html')) continue;
		if (!(await idsOf(page)).has(decode(fragment))) broken.push(`${source} -> ${href} (no such id on that page)`);
	}
}
for (const b of [...new Set(broken)]) console.error(`broken link: ${b}`);
console.log(`${new Set(broken).size} broken internal link(s)`);
process.exit(broken.length ? 1 : 0);
