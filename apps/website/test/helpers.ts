// Reads the repository's content the way the site does, without Astro: every docs page's frontmatter and every
// competency. "Published" means what a production build means: not `draft: true`.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parse } from 'yaml';

export const ROOT = new URL('../../../', import.meta.url).pathname;
export const DOCS = join(ROOT, 'content/docs');
export const DIST = join(ROOT, 'apps/website/.amplify/static');

export interface Page {
	/** Path under content/docs, e.g. "ecs/express-first-deployment.mdx". */
	file: string;
	/** Site URL, e.g. "/ecs/express-first-deployment/". */
	url: string;
	section: string;
	fm: Record<string, any>;
	body: string;
}

function walk(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
		e.isDirectory() ? walk(join(dir, e.name)) : /\.mdx?$/.test(e.name) ? [join(dir, e.name)] : [],
	);
}

export function pages(): Page[] {
	return walk(DOCS)
		.sort()
		.map((path) => {
			const raw = readFileSync(path, 'utf8');
			const m = raw.match(/^---\n([\s\S]*?)\n---\n?/);
			const file = relative(DOCS, path);
			const slug = file.replace(/\.mdx?$/, '').replace(/(^|\/)index$/, '');
			return { file, url: slug ? `/${slug}/` : '/', section: file.split('/')[0], fm: (m && parse(m[1])) ?? {}, body: m ? raw.slice(m[0].length) : raw };
		});
}
export const published = (p: Page) => p.fm.draft !== true;

export interface Competency {
	id: string;
	title: string;
	domain: string;
	level: string;
	roles: string[];
	requires?: string[];
	file: string;
}
export function competencies(): Competency[] {
	const dir = join(ROOT, 'content/competencies');
	return readdirSync(dir)
		.filter((f) => f.endsWith('.yaml'))
		.sort()
		.flatMap((file) => (parse(readFileSync(join(dir, file), 'utf8')) as Omit<Competency, 'file'>[]).map((c) => ({ ...c, file })));
}

/** The built page for a site URL, or a clear failure if the site hasn't been built. */
export function built(url: string): string {
	if (!existsSync(DIST)) throw new Error(`No built site at ${DIST}. Run "npm run build" first (npm run check does both).`);
	const path = join(DIST, url, url.endsWith('/') ? 'index.html' : '');
	if (!existsSync(path)) throw new Error(`The built site has no ${url} (looked for ${relative(ROOT, path)})`);
	return readFileSync(path, 'utf8');
}
