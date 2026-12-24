#!/usr/bin/env node
// Amplify stages its assets before the Starlight Pagefind and Astro sitemap integrations finish.
// Copy their generated output into the directory Amplify actually serves.
import { cp, readdir } from 'node:fs/promises';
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
