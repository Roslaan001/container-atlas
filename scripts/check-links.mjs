#!/usr/bin/env node
// Checks that every internal link in the built site points at a page or file that exists.
// Run after `npm run build`. External links are checked by a scheduled workflow instead,
// because third-party sites make pull request checks flaky.
import { readdir, readFile, stat } from 'node:fs/promises';
import { join, relative } from 'node:path';

const DIST = new URL('../apps/website/dist/', import.meta.url).pathname;

async function* walk(dir) {
	for (const e of await readdir(dir, { withFileTypes: true })) {
		const p = join(dir, e.name);
		if (e.isDirectory()) yield* walk(p);
		else if (e.name.endsWith('.html')) yield p;
	}
}
const exists = (p) => stat(p).then(() => true, () => false);

const broken = [];
for await (const file of walk(DIST)) {
	const html = await readFile(file, 'utf8');
	for (const [, href] of html.matchAll(/href="(\/[^"#?]*)/g)) {
		if (href.startsWith('//')) continue;
		const target = join(DIST, decodeURIComponent(href));
		if (!((await exists(target)) && ((await stat(target)).isFile() || (await exists(join(target, 'index.html')))))) {
			broken.push(`${relative(DIST, file)} -> ${href}`);
		}
	}
}
for (const b of [...new Set(broken)]) console.error(`broken link: ${b}`);
console.log(`${new Set(broken).size} broken internal link(s)`);
process.exit(broken.length ? 1 : 0);
