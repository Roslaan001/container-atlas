// The one place that says which labs exist. The Labs page, the service chooser and the content checks all
// derive lab availability from each lab's own `atlas.lab` frontmatter, so no page has to state by hand which
// services have labs (and go stale when a lab is added). The mapping and grouping live in lab-services.ts,
// which has no Astro imports, so the content checks and tests use the same code.
import { getCollection, type CollectionEntry } from 'astro:content';
import { published } from './published';
import { SERVICE_ORDER, type Service } from './chooser.ts';
import { SECTION, SERVICE_OF_SECTION, STATUS, groupLabsByService, sortLabs, type LabRef } from './lab-services.ts';

export { SECTION, SERVICE_OF_SECTION, STATUS };
/** The services the service chooser compares. */
export const SERVICES = SERVICE_ORDER;
export type { Service };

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
	status: string;
	duration_minutes: number;
}

/** Every published lab, in Labs page order: by section, then shortest first. */
export async function getLabs(): Promise<Lab[]> {
	const docs = await getCollection('docs', (d) => published(d) && d.data.atlas?.type === 'lab' && !!d.data.atlas.lab);
	return sortLabs(
		docs.map((doc) => {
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
				status: doc.data.atlas!.status,
				duration_minutes: doc.data.atlas!.lab!.duration_minutes,
			};
		}),
	);
}

/** For each chooser service, its labs (possibly none), as plain data a client script can use. */
export async function labsByService(): Promise<Record<Service, LabRef[]>> {
	return groupLabsByService(await getLabs());
}
