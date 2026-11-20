// @ts-check
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import { parse } from 'yaml';

// Content lives in the repository's top-level content/docs, not in src/content/docs, so
// Starlight's `autogenerate` sidebar option can't see it (it only scans its default folder).
// This builds each section's links from the folder instead, honouring each page's
// `sidebar.order` and `sidebar.label` frontmatter, the same way autogenerate would.
const DOCS = new URL('../../content/docs/', import.meta.url);

/** @param {string} dir */
function section(dir) {
	// A section with no folder yet just has no pages, rather than breaking the build.
	if (!existsSync(new URL(`${dir}/`, DOCS))) return [];
	const files = readdirSync(new URL(`${dir}/`, DOCS)).filter((f) => /\.mdx?$/.test(f) && !f.startsWith('_'));
	const pages = files.map((file) => {
		const text = readFileSync(new URL(`${dir}/${file}`, DOCS), 'utf8');
		const fm = parse(text.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? '') ?? {};
		const name = file.replace(/\.mdx?$/, '');
		return {
			slug: name === 'index' ? dir : `${dir}/${name}`,
			label: fm.sidebar?.label ?? fm.title,
			order: fm.sidebar?.order ?? (name === 'index' ? 0 : Number.MAX_SAFE_INTEGER),
		};
	});
	pages.sort((a, b) => a.order - b.order || String(a.label).localeCompare(String(b.label)));
	return pages.map(({ slug, label }) => ({ slug, label }));
}

const SECTIONS = [
	['Foundations', 'foundations'],
	['Amazon ECS', 'ecs'],
	['Amazon EKS', 'eks'],
	['Lambda container images', 'lambda'],
	['AWS Batch', 'batch'],
	['Elastic Beanstalk', 'elastic-beanstalk'],
	['ROSA', 'rosa'],
	['Architecture', 'architecture'],
	['Networking', 'networking'],
	['Observability', 'observability'],
	['Security', 'security'],
	['Cost engineering', 'cost'],
	['Best practices', 'practices'],
	['Incident Library', 'incidents'],
	['About', 'about'],
];

export default defineConfig({
	// Change when a custom domain is set up.
	site: 'https://container-atlas.abdulsomad005.workers.dev',
	integrations: [
		starlight({
			title: 'Container Atlas',
			description: 'The open-source field guide to container engineering on AWS.',
			social: [{ icon: 'github', label: 'GitHub', href: 'https://github.com/Roslaan001/container-atlas' }],
			// Entry file paths are relative to apps/website (for example ../../content/docs/…), so the
			// base points there and the URL resolves to the file's real place in the repository.
			editLink: { baseUrl: 'https://github.com/Roslaan001/container-atlas/edit/main/apps/website/' },
			customCss: ['./src/styles/atlas.css'],
			// Link previews (Slack, LinkedIn, X). Regenerate with scripts/make-og-image.py.
			head: [
				{ tag: 'meta', attrs: { property: 'og:image', content: 'https://container-atlas.abdulsomad005.workers.dev/og.png' } },
				{ tag: 'meta', attrs: { property: 'og:image:width', content: '1200' } },
				{ tag: 'meta', attrs: { property: 'og:image:height', content: '630' } },
				{ tag: 'meta', attrs: { property: 'og:image:alt', content: 'Container Atlas: the open-source field guide to container engineering on AWS' } },
				{ tag: 'meta', attrs: { name: 'twitter:card', content: 'summary_large_image' } },
			],
			components: {
				PageTitle: './src/components/PageTitle.astro',
				MarkdownContent: './src/components/MarkdownContent.astro',
			},
			sidebar: [
				{ label: 'Learning paths', link: '/paths/' },
				{ label: 'Roadmap', link: '/roadmap/' },
				{ label: 'Labs', link: '/labs/' },
				...SECTIONS.map(([label, dir]) => ({ label, collapsed: true, items: section(dir) })),
			],
		}),
	],
});
