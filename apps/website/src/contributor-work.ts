export const CONTRIBUTOR_WORK_KINDS = ['forge-scenario', 'testing', 'infrastructure', 'community', 'engineering'] as const;
export type ContributorWorkKind = (typeof CONTRIBUTOR_WORK_KINDS)[number];

export interface ContributorWork {
	kind: ContributorWorkKind;
	summary: string;
	evidence_url: string;
}

const labels: Record<ContributorWorkKind, string> = {
	'forge-scenario': 'Forge scenario',
	testing: 'Testing',
	infrastructure: 'Infrastructure',
	community: 'Community support',
	engineering: 'Engineering',
};

export function presentContributorWork(work: ContributorWork) {
	return { ...work, label: labels[work.kind] };
}

export function sortContributorRows<T extends { person: { name: string } }>(rows: readonly T[]): T[] {
	return [...rows].sort((a, b) => a.person.name.localeCompare(b.person.name));
}
