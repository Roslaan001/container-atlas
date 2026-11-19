// @ts-check
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';

export default defineConfig({
	// TODO: set once hosting and domain are decided.
	// site: 'https://example.org',
	integrations: [
		starlight({
			title: 'Container Atlas',
			description: 'The open-source field guide to container engineering on AWS.',
			// TODO: point at the real repository once it exists.
			// social: [{ icon: 'github', label: 'GitHub', href: 'https://github.com/<org>/container-atlas' }],
			customCss: ['./src/styles/atlas.css'],
			components: {
				PageTitle: './src/components/PageTitle.astro',
			},
			sidebar: [
				{ label: 'Roadmap', link: '/roadmap/' },
				{ label: 'Foundations', items: [{ autogenerate: { directory: 'foundations' } }] },
				{ label: 'Amazon ECS', items: [{ autogenerate: { directory: 'ecs' } }] },
				{ label: 'Amazon EKS', items: [{ autogenerate: { directory: 'eks' } }] },
				{ label: 'Best practices', items: [{ autogenerate: { directory: 'practices' } }] },
				{ label: 'Incident Library', items: [{ autogenerate: { directory: 'incidents' } }] },
				{ label: 'About', items: [{ autogenerate: { directory: 'about' } }] },
			],
		}),
	],
});
