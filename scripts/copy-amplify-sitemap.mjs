#!/usr/bin/env node
// The Amplify adapter finalizes its static output before Astro's sitemap integration writes files.
// Copy the generated sitemap into the directory Amplify serves so robots.txt and page metadata resolve.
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
