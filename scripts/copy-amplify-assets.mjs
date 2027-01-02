#!/usr/bin/env node
// Amplify stages its assets before the Starlight Pagefind and Astro sitemap integrations finish.
// Copy their generated output into the directory Amplify actually serves, and make sure the
// deployment manifest routes static discovery/public files ahead of Starlight's SSR catch-all.
import { cp, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const REVALIDATE = 'public, max-age=0, must-revalidate';
export const DISALLOW_ALL_ROBOTS = 'User-agent: *\nDisallow: /\n';
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export async function listPublicFiles(dir, prefix = '') {
	const entries = await readdir(dir, { withFileTypes: true });
	const files = [];
	for (const entry of entries) {
		const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
		if (entry.isDirectory()) files.push(...(await listPublicFiles(join(dir, entry.name), relative)));
		else if (entry.isFile()) files.push(relative);
	}
	return files.sort();
}

export async function copyAmplifyAssets({
	website = new URL('../apps/website/', import.meta.url).pathname,
	disallowRobots = process.env.ROBOTS_DISALLOW === 'true',
} = {}) {
	const source = join(website, 'dist/client');
	const destination = join(website, '.amplify/static');
	const publicDir = join(website, 'public');
	const sitemapFiles = (await readdir(source))
		.filter((file) => /^sitemap(?:-index|-\d+)?\.xml$/.test(file))
		.sort();

	if (!sitemapFiles.includes('sitemap-index.xml')) {
		throw new Error('Astro did not generate sitemap-index.xml');
	}

	for (const file of sitemapFiles) await cp(join(source, file), join(destination, file));

	await cp(join(source, 'pagefind'), join(destination, 'pagefind'), { recursive: true });
	if (disallowRobots) {
		await writeFile(join(destination, 'robots.txt'), DISALLOW_ALL_ROBOTS);
	} else {
		await cp(join(source, 'robots.txt'), join(destination, 'robots.txt'));
	}

	const publicFiles = await listPublicFiles(publicDir);

	// Hybrid Astro builds with Starlight emit catch-all compute routes (`^(?:\/(.*?))?\/?$`) ahead of
	// the final `^/.*$` static catch-all. Emit explicit static routes ahead of compute for discovery
	// files, Pagefind assets, public files (including subdirectories), and prerendered lab archives
	// so Amplify serves them directly from `.amplify/static` instead of 404ing through the SSR server.
	const explicitStaticSources = [
		...new Set([
			...publicFiles.map((file) => `^/${escapeRegex(file)}$`),
			...sitemapFiles.map((file) => `^/${escapeRegex(file)}$`),
			'^/pagefind/.*$',
		]),
	];

	try {
		if ((await stat(join(destination, 'lab-files'))).isDirectory()) {
			explicitStaticSources.push('^/lab-files/.*\\.tar\\.gz$');
		}
	} catch {
		// No prerendered lab archives in this build.
	}

	const manifestPath = join(website, '.amplify/deployment-manifest.json');
	const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
	const routes = manifest.routes ?? [];
	const existingSources = new Set(routes.map((route) => route.source));
	const newStaticRoutes = explicitStaticSources
		.filter((pattern) => !existingSources.has(pattern))
		.map((pattern) => ({
			source: pattern,
			target: {
				kind: 'static',
				cacheControl: REVALIDATE,
			},
			fallback: {
				kind: 'static',
			},
		}));

	const firstComputeIndex = routes.findIndex((route) => route.target?.kind === 'compute');
	if (newStaticRoutes.length > 0) {
		if (firstComputeIndex === -1) routes.push(...newStaticRoutes);
		else routes.splice(firstComputeIndex, 0, ...newStaticRoutes);
	}

	// Amplify's generated manifest gives every static route a one-hour cache lifetime.
	// Revalidate published pages and discovery files so a deploy can't leave browsers
	// looking at an older site. Content-hashed Astro assets retain their long cache.
	for (const route of routes) {
		if (route.target?.kind === 'static' && route.source !== '^/_astro/.*$') {
			route.target.cacheControl = REVALIDATE;
		}
	}

	manifest.routes = routes;
	await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	await copyAmplifyAssets();
}
