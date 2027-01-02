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

// Keep detailed content contextual and collapsed. Top-level sections follow learner tasks
// while Starlight search remains available for direct discovery across published docs.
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
/** @param {[string, string][]} list */
const groups = (list) => list.map(([label, dir]) => ({ label, collapsed: true, items: section(dir) }));

const SITE_URL = process.env.SITE_URL ?? 'https://container-atlas.amplify.app';

export default defineConfig({
	// Amplify sets SITE_URL per environment so canonical links point at the deployed site.
	site: SITE_URL,
	output: 'static',
	adapter: amplify(),
	integrations: [
		sitemap(),
		// Register before Starlight so Mermaid fences become diagrams instead of highlighted code.
		mermaid({ theme: 'neutral', autoTheme: true }),
		starlight({
			title: 'Container Atlas',
			logo: { dark: './src/assets/atlas-mark.svg', light: './src/assets/atlas-mark-light.svg', alt: '' },
			description: 'Learn, build, troubleshoot, and demonstrate container engineering skills across AWS container services and the technologies behind them.',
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
				{ tag: 'meta', attrs: { property: 'og:image', content: `${SITE_URL}/og.png` } },
				{ tag: 'meta', attrs: { property: 'og:image:width', content: '1200' } },
				{ tag: 'meta', attrs: { property: 'og:image:height', content: '630' } },
				{ tag: 'meta', attrs: { property: 'og:image:alt', content: 'Container Atlas: the open-source field guide to container engineering on AWS' } },
				{ tag: 'meta', attrs: { name: 'twitter:card', content: 'summary_large_image' } },
				...(process.env.GOOGLE_SITE_VERIFICATION
					? [{ tag: /** @type {const} */ ('meta'), attrs: { name: 'google-site-verification', content: process.env.GOOGLE_SITE_VERIFICATION } }]
					: []),
				...(process.env.CF_ANALYTICS_TOKEN
					? [
							{
								tag: /** @type {const} */ ('script'),
								attrs: {
									defer: true,
									src: 'https://static.cloudflareinsights.com/beacon.min.js',
									'data-cf-beacon': JSON.stringify({ token: process.env.CF_ANALYTICS_TOKEN }),
								},
							},
						]
					: []),
			],
			components: {
				Header: './src/components/Header.astro',
				ThemeSelect: './src/components/AtlasThemeSelect.astro',
				PageTitle: './src/components/PageTitle.astro',
				MarkdownContent: './src/components/MarkdownContent.astro',
			},
			sidebar: [
				{
					label: 'Start Learning',
					items: [
						{ label: 'Choose a learning path', link: '/paths/' },
						{ label: 'Beginner foundations', slug: 'foundations' },
						{ label: 'Docker fundamentals', slug: 'docker' },
						{ label: 'Kubernetes fundamentals', slug: 'kubernetes' },
					],
				},
				{
					label: 'Explore',
					items: [
						{ label: 'AWS container services', collapsed: true, items: groups(SERVICES) },
						{ label: 'Choose a service', slug: 'architecture/choosing-a-service' },
						{ label: 'How container platforms fit together', slug: 'architecture/container-platform-flow' },
						{ label: 'AWS container news', link: '/news/' },
					],
				},
				{
					label: 'Practice',
					items: [
						{ label: 'Hands-on labs', link: '/labs/' },
						{ label: 'Hosted sandbox (beta)', collapsed: true, items: section('sandbox') },
						{ label: 'Container Atlas Forge', link: '/forge/' },
						{ label: 'Capstones and practice guides', slug: 'practices' },
					],
				},
				{ label: 'Investigate', items: [{ label: 'Incident library', slug: 'incidents' }] },
				{
					label: 'Reference',
					items: [
						{ label: 'Networking', collapsed: true, items: section('networking') },
						{ label: 'Security', collapsed: true, items: section('security') },
						{ label: 'Observability', collapsed: true, items: section('observability') },
						{ label: 'Cost engineering', collapsed: true, items: section('cost') },
						{ label: 'Content status and verification', slug: 'about/content-status' },
						{ label: 'Competency coverage', link: '/coverage/' },
						{ label: 'Cost estimator', link: '/pricing/' },
					],
				},
				{
					label: 'My Progress',
					items: [
						{ label: 'Competency roadmap and progress', link: '/roadmap/' },
						{ label: 'Knowledge assessments', link: '/assessments/' },
						{ label: 'Engineering portfolio export', link: '/portfolio/' },
					],
				},
				{
					label: 'Contribute',
					items: [
						{ label: 'Contribution guide', link: '/contribute/' },
						{ label: 'Contributor recognition', slug: 'about/contributors' },
						{ label: 'Open proposals and issues', link: 'https://github.com/Roslaan001/container-atlas/issues' },
					],
				},
			],
		}),
	],
});
