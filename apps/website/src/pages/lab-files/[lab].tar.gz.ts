// Each lab's files (labs/<lab>/ in the repository) as a download on the site itself, so a reader can run a lab
// without cloning the repository: /lab-files/<lab>.tar.gz unpacks to a <lab>/ folder. Built at build time from the
// same files the lab pages describe. Written as a plain ustar archive with node:zlib, so no extra dependency.
import type { APIRoute, GetStaticPaths } from 'astro';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { parse } from 'yaml';

// Astro bundles this route into dist/server before running getStaticPaths, so
// import.meta.url points at the generated chunk rather than this source file.
const LABS = resolve(process.cwd(), '../../labs');
const DOCS = resolve(process.cwd(), '../../content/docs');

/** Markdown pages below the content root. */
function pages(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
		const path = join(dir, e.name);
		if (e.isDirectory()) return pages(path);
		return /\.mdx?$/.test(e.name) && !e.name.startsWith('_') ? [path] : [];
	});
}

export const getStaticPaths: GetStaticPaths = () => {
	// Only build archives that a published lab page links. A directory may exist for an unpublished draft;
	// making that archive public would bypass the content's draft status.
	const linked = new Set<string>();
	for (const path of pages(DOCS)) {
		const raw = readFileSync(path, 'utf8');
		const match = raw.match(/^---\n([\s\S]*?)\n---\n?/);
		const frontmatter = match ? parse(match[1]) ?? {} : {};
		if (frontmatter.draft === true || frontmatter.atlas?.type !== 'lab' || !frontmatter.atlas.lab) continue;
		for (const [, lab] of (match ? raw.slice(match[0].length) : raw).matchAll(/\/lab-files\/([a-z0-9-]+)\.tar\.gz/g)) linked.add(lab);
	}
	return readdirSync(LABS, { withFileTypes: true })
		.filter((e) => e.isDirectory() && linked.has(e.name))
		.map((e) => ({ params: { lab: e.name } }));
};

/** Every file under dir, skipping dotfiles (a lab's local .state) and folders like __pycache__. */
function files(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true })
		.filter((e) => !e.name.startsWith('.') && e.name !== '__pycache__')
		.flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]))
		.sort();
}

function header(name: string, size: number, mode: number, mtime: number): Buffer {
	const h = Buffer.alloc(512);
	const put = (s: string, at: number, len: number) => h.write(s.slice(0, len), at, len, 'utf8');
	const oct = (n: number, len: number) => n.toString(8).padStart(len - 1, '0') + '\0';
	if (Buffer.byteLength(name) > 100) throw new Error(`lab file path too long for a tar header: ${name}`);
	put(name, 0, 100);
	put(oct(mode, 8), 100, 8);
	put(oct(0, 8), 108, 8); // uid
	put(oct(0, 8), 116, 8); // gid
	put(oct(size, 12), 124, 12);
	put(oct(mtime, 12), 136, 12);
	h.fill(' ', 148, 156); // checksum placeholder
	put('0', 156, 1); // regular file
	put('ustar\0', 257, 6);
	put('00', 263, 2);
	let sum = 0;
	for (const b of h) sum += b;
	put(sum.toString(8).padStart(6, '0') + '\0 ', 148, 8);
	return h;
}

export const GET: APIRoute = ({ params }) => {
	const lab = params.lab!;
	const root = join(LABS, lab);
	const parts: Buffer[] = [];
	for (const path of files(root)) {
		const data = readFileSync(path);
		const st = statSync(path);
		const executable = (st.mode & 0o111) !== 0 || path.endsWith('.sh');
		parts.push(header(`${lab}/${relative(root, path)}`, data.length, executable ? 0o755 : 0o644, Math.floor(st.mtimeMs / 1000)));
		parts.push(data, Buffer.alloc((512 - (data.length % 512)) % 512));
	}
	parts.push(Buffer.alloc(1024)); // end of archive
	return new Response(gzipSync(Buffer.concat(parts)), {
		headers: { 'Content-Type': 'application/gzip' },
	});
};
