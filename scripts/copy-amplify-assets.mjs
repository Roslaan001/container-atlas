#!/usr/bin/env node
// Amplify stages its assets before the Starlight Pagefind and Astro sitemap integrations finish.
// Copy their generated output into the directory Amplify actually serves.
import { cp, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const website = new URL('../apps/website/', import.meta.url).pathname;
const source = join(website, 'dist/client');
const destination = join(website, '.amplify/static');
const files = (await readdir(source)).filter((file) => /^sitemap(?:-index|-\d+)?\.xml$/.test(file));

if (!files.includes('sitemap-index.xml')) {
	throw new Error('Astro did not generate sitemap-index.xml');
}

for (const file of files) await cp(join(source, file), join(destination, file));

await cp(join(source, 'pagefind'), join(destination, 'pagefind'), { recursive: true });
await cp(join(source, 'robots.txt'), join(destination, 'robots.txt'));

// Amplify's generated manifest gives every static route a one-hour cache lifetime.
// Revalidate published pages and discovery files so a deploy can't leave browsers
// looking at an older site. Content-hashed Astro assets retain their long cache.
const manifestPath = join(website, '.amplify/deployment-manifest.json');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
for (const route of manifest.routes ?? []) {
	if (route.target?.kind === 'static' && route.source !== '^/_astro/.*$') {
		route.target.cacheControl = 'public, max-age=0, must-revalidate';
	}
}
await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
