#!/usr/bin/env node
// docs.aws.amazon.com answers HTTP 200 even for pages that don't exist; the page then has a
// generic title such as "Amazon Elastic Container Service". Generic link checkers can't see that,
// so this script fetches every AWS documentation link in content/ and checks the page title.
// Run on a schedule, not in pull requests: it depends on a third-party site.
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setDefaultResultOrder } from 'node:dns';

// Prefer IPv4: on networks with broken IPv6, IPv6-first lookups make every fetch fail.
setDefaultResultOrder('ipv4first');

const ROOT = new URL('../content/', import.meta.url).pathname;
async function* walk(dir) {
	for (const e of await readdir(dir, { withFileTypes: true })) {
		const p = join(dir, e.name);
		if (e.isDirectory()) yield* walk(p);
		else if (/\.(mdx?|ya?ml)$/.test(e.name)) yield p;
	}
}
const urls = new Map();
for await (const f of walk(ROOT)) {
	for (const [u] of (await readFile(f, 'utf8')).matchAll(/https:\/\/docs\.aws\.amazon\.com\/[^\s)"'`>\]]+/g)) {
		const clean = u.replace(/[.,]+$/, '');
		urls.set(clean, [...(urls.get(clean) ?? []), f.slice(ROOT.length)]);
	}
}
let bad = 0;
for (const [u, files] of urls) {
	try {
		// Retry network errors so that one blip doesn't fail the whole run.
		let res;
		for (let attempt = 1; ; attempt++) {
			try {
				res = await fetch(u, { redirect: 'follow' });
				break;
			} catch (e) {
				if (attempt === 3) throw e;
				await new Promise((r) => setTimeout(r, 2000 * attempt));
			}
		}
		const title = ((await res.text()).match(/<title>([^<]*)/) ?? [])[1]?.trim() ?? '';
		// Real pages are titled "<Page> - <Service>". A bare service name means "not found".
		if (!res.ok || !title.includes(' - ')) {
			bad++;
			console.error(`broken: ${u} (HTTP ${res.status}, title "${title}") in ${[...new Set(files)].join(', ')}`);
		}
	} catch (e) {
		bad++;
		console.error(`error: ${u}: ${e.message}`);
	}
}
console.log(`${urls.size} AWS documentation link(s) checked, ${bad} broken`);
process.exit(bad ? 1 : 0);
