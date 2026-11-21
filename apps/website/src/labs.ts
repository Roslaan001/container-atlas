// The one place that says which labs exist. The Labs page, the service chooser and the content checks all
// derive lab availability from each lab's own `atlas.lab` frontmatter through this module, so no page has
// to state by hand which services have labs (and go stale when a lab is added).
import { getCollection, type CollectionEntry } from 'astro:content';
import { published } from './published';

/** The services the service chooser compares, keyed the way it keys them. */
export const SERVICES = ['ecs', 'eks', 'lambda', 'batch', 'beanstalk', 'rosa'] as const;
export type Service = (typeof SERVICES)[number];

/** Docs section (first path segment) → section name. Order is the Labs page order. */
export const SECTION: Record<string, string> = {
	foundations: 'Foundations',
	ecs: 'Amazon ECS',
	eks: 'Amazon EKS',
	lambda: 'Lambda',
	batch: 'AWS Batch',
	'elastic-beanstalk': 'Elastic Beanstalk',
	rosa: 'ROSA',
	architecture: 'Architecture',
};

/** Docs section → the chooser service a lab in that section teaches. Sections not listed teach none. */
export const SERVICE_OF_SECTION: Record<string, Service> = {
	ecs: 'ecs',
	eks: 'eks',
	lambda: 'lambda',
	batch: 'batch',
	'elastic-beanstalk': 'beanstalk',
	rosa: 'rosa',
};

export const STATUS: Record<string, string> = {
	draft: 'Draft',
	reviewed: 'Reviewed',
	'locally-tested': 'Locally tested',
	'aws-verified': 'AWS verified',
	'needs-revalidation': 'Needs revalidation',
};

type Atlas = NonNullable<CollectionEntry<'docs'>['data']['atlas']>;
export interface Lab {
	doc: CollectionEntry<'docs'>;
	atlas: Atlas;
	lab: NonNullable<Atlas['lab']>;
	section: string;
	service: Service | null;
	/** The page title without its "Lab: " prefix. */
	title: string;
	url: string;
}

/** Every published lab, in Labs page order: by section, then shortest first. */
export async function getLabs(): Promise<Lab[]> {
	const docs = await getCollection('docs', (d) => published(d) && d.data.atlas?.type === 'lab' && !!d.data.atlas.lab);
	const order = Object.keys(SECTION);
	return docs
		.map((doc) => {
			const section = doc.id.split('/')[0];
			const title = doc.data.title.replace(/^Lab: /, '');
			return {
				doc,
				atlas: doc.data.atlas!,
				lab: doc.data.atlas!.lab!,
				section,
				service: SERVICE_OF_SECTION[section] ?? null,
				title: title.charAt(0).toUpperCase() + title.slice(1),
				url: `/${doc.id}/`,
			};
		})
		.sort((x, y) => order.indexOf(x.section) - order.indexOf(y.section) || x.lab.duration_minutes - y.lab.duration_minutes);
}

/** For each chooser service, its labs (possibly none), as plain data a client script can use. */
export async function labsByService(): Promise<Record<Service, { title: string; url: string; status: string; statusLabel: string }[]>> {
	const out = Object.fromEntries(SERVICES.map((s) => [s, []])) as unknown as Record<Service, { title: string; url: string; status: string; statusLabel: string }[]>;
	for (const l of await getLabs()) {
		if (l.service) out[l.service].push({ title: l.title, url: l.url, status: l.atlas.status, statusLabel: STATUS[l.atlas.status] ?? l.atlas.status });
	}
	return out;
}
