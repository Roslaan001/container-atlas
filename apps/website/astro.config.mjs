// @ts-check
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import starlight from '@astrojs/starlight';
import amplify from '@aws-amplifygen3/adapter-astro';
import mermaid from 'astro-mermaid';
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
	const pages = files.flatMap((file) => {
		const text = readFileSync(new URL(`${dir}/${file}`, DOCS), 'utf8');
		const fm = parse(text.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? '') ?? {};
		const name = file.replace(/\.mdx?$/, '');
		// Draft pages aren't built for production, so a sidebar link to one would break the build.
		if (fm.draft === true) return [];
		return {
			slug: name === 'index' ? dir : `${dir}/${name}`,
			label: fm.sidebar?.label ?? fm.title,
			order: fm.sidebar?.order ?? (name === 'index' ? 0 : Number.MAX_SAFE_INTEGER),
		};
	});
	pages.sort((a, b) => a.order - b.order || String(a.label).localeCompare(String(b.label)));
	return pages.map(({ slug, label }) => ({ slug, label }));
}

// The sidebar has four groups, each organised one way: where to start, the services, cross-cutting
// topics, and the libraries of labs, incidents and practices. Mixing service, topic and content-type
// sections at one level made it hard to tell where anything lived.
const SERVICES = [
	['Amazon ECS', 'ecs'],
	['Amazon EKS', 'eks'],
	['AWS Fargate', 'fargate'],
	['Lambda container images', 'lambda'],
	['AWS Batch', 'batch'],
	['Elastic Beanstalk', 'elastic-beanstalk'],
	['ROSA', 'rosa'],
	['Amazon ECR', 'ecr'],
];
const TOPICS = [
	['Networking', 'networking'],
	['Observability', 'observability'],
	['Security', 'security'],
	['Cost (FinOps)', 'cost'],
];
/** @param {[string, string][]} list */
const groups = (list) => list.map(([label, dir]) => ({ label, collapsed: true, items: section(dir) }));

export default defineConfig({
	// Amplify sets SITE_URL per environment so canonical links point at the deployed site.
	site: process.env.SITE_URL ?? 'https://preview-n45x--container-atlas.amplify.app',
	output: 'static',
	adapter: amplify(),
	integrations: [
		sitemap(),
		// Register before Starlight so Mermaid fences become diagrams instead of highlighted code.
		mermaid({ theme: 'neutral', autoTheme: true }),
		starlight({
			title: 'Container Atlas',
			logo: { dark: './src/assets/atlas-mark.svg', light: './src/assets/atlas-mark-light.svg', alt: '' },
			description: 'The open-source field guide to container engineering on AWS.',
			social: [{ icon: 'github', label: 'GitHub', href: 'https://github.com/Roslaan001/container-atlas' }],
			// Entry file paths are relative to apps/website (for example ../../content/docs/…), so the
			// base points there and the URL resolves to the file's real place in the repository.
			editLink: { baseUrl: 'https://github.com/Roslaan001/container-atlas/edit/main/apps/website/' },
			customCss: ['./src/styles/atlas.css'],
			// Starlight's Markdown features (asides such as :::caution, heading anchor links) only apply to
			// its default docs folder unless other folders are listed here. Our content lives outside it.
			markdown: {
				processedDirs: ['../../content/docs'],
				syntaxHighlight: { type: 'shiki', excludeLangs: ['mermaid'] },
			},
			// Link previews (Slack, LinkedIn, X). Regenerate with scripts/make-og-image.py.
			head: [
				{
					tag: 'script',
					content: `(() => {
						const key = 'starlight-theme';
						const initializedKey = 'container-atlas-theme-initialized-v1';
						try {
							const saved = localStorage.getItem(key);
							const firstVisit = localStorage.getItem(initializedKey) !== '1';
							const theme = saved === 'light' || saved === 'dark'
								? saved
								: firstVisit
									? 'dark'
									: matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
							if (firstVisit && !saved) localStorage.setItem(key, 'dark');
							localStorage.setItem(initializedKey, '1');
							document.documentElement.dataset.theme = theme;
							document.documentElement.style.colorScheme = theme;
						} catch {
							document.documentElement.dataset.theme = 'dark';
							document.documentElement.style.colorScheme = 'dark';
						}
					})();`,
				},
				{ tag: 'meta', attrs: { property: 'og:image', content: `${process.env.SITE_URL ?? 'https://preview-n45x--container-atlas.amplify.app'}/og.png` } },
				{ tag: 'meta', attrs: { property: 'og:image:width', content: '1200' } },
				{ tag: 'meta', attrs: { property: 'og:image:height', content: '630' } },
				{ tag: 'meta', attrs: { property: 'og:image:alt', content: 'Container Atlas: the open-source field guide to container engineering on AWS' } },
				{ tag: 'meta', attrs: { name: 'twitter:card', content: 'summary_large_image' } },
			],
			components: {
				Header: './src/components/Header.astro',
				PageTitle: './src/components/PageTitle.astro',
				MarkdownContent: './src/components/MarkdownContent.astro',
			},
			sidebar: [
				{
					label: 'Start here',
					items: [
						{ label: 'Forge engineering lab', link: '/forge/' },
						{ label: 'Learning paths', link: '/paths/' },
						{ label: 'Knowledge assessments', link: '/assessments/' },
						{ label: 'Engineering portfolio export', link: '/portfolio/' },
						{ label: 'Choosing a service', slug: 'architecture/choosing-a-service' },
						{ label: 'Cost estimator', link: '/pricing/' },
						{ label: 'Foundations', collapsed: true, items: section('foundations') },
						{ label: 'Docker', collapsed: true, items: section('docker') },
						{ label: 'Kubernetes fundamentals', collapsed: true, items: section('kubernetes') },
					],
				},
				{ label: 'Services', items: groups(SERVICES) },
				{ label: 'Topics', items: groups(TOPICS) },
				{
					label: 'Library',
					items: [
						{ label: 'Labs', link: '/labs/' },
						{ label: 'Incident Library', collapsed: true, items: section('incidents') },
						{ label: 'Best practices', collapsed: true, items: section('practices') },
						{ label: 'Roadmap', link: '/roadmap/' },
						{ label: 'AWS container news', link: '/news/' },
					],
				},
				{
					label: 'About',
					collapsed: true,
					items: [{ label: 'Contribute', slug: 'about/contributors' }, ...section('about').filter((item) => item.slug !== 'about/contributors')],
				},
			],
		}),
	],
});
