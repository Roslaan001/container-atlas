import type { CollectionEntry } from 'astro:content';
import { scenarios } from './forge/scenarios';

export function competencyHref(id: string) {
	return `/competencies/${id}/`;
}

export function scenarioHref(id: string) {
	return `/forge/scenarios/${id}/`;
}

export function assessmentHref(id: string) {
	return `/assessments/#${id}`;
}

export const activityGroups = [
	{ label: 'Learn the concepts', types: ['lesson', 'concept'] },
	{ label: 'Build and practise', types: ['lab', 'practice'] },
	{ label: 'Investigate a failure', types: ['incident'] },
	{ label: 'Explore references and decisions', types: ['reference', 'case-study'] },
];

export function relatesTo(entry: { data: { atlas?: { competencies: { id: string }[] } } }, ids: ReadonlySet<string>) {
	return entry.data.atlas?.competencies.some(({ id }) => ids.has(id)) ?? false;
}

export function relatedScenarios(ids: ReadonlySet<string>) {
	return scenarios.filter(({ competencies }) => competencies.some(({ id }) => ids.has(id)));
}

export function relatedAssessments(assessments: CollectionEntry<'assessments'>[], ids: ReadonlySet<string>) {
	return assessments.filter(({ data }) => data.competencies.some(({ id }) => ids.has(id)));
}

export function documentsByCompetency(docs: CollectionEntry<'docs'>[]) {
	const index = new Map<string, CollectionEntry<'docs'>[]>();
	for (const doc of docs) {
		for (const { id } of doc.data.atlas?.competencies ?? []) {
			const entries = index.get(id) ?? [];
			entries.push(doc);
			index.set(id, entries);
		}
	}
	for (const entries of index.values()) {
		entries.sort((a, b) => (a.data.sidebar?.order ?? 999) - (b.data.sidebar?.order ?? 999) || a.data.title.localeCompare(b.data.title));
	}
	return index;
}

export function evidenceHref(id: string, activity?: string) {
	const query = new URLSearchParams({ evidence: id });
	if (activity) query.set('activity', activity);
	return `/roadmap/?${query}#activity-evidence-title`;
}
