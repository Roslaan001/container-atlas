export type CoverageSource = {
	id: string;
	competencyIds: string[];
	status?: string;
};

export type CoverageCategory = 'lessons' | 'labs' | 'incidents' | 'practices' | 'assessments' | 'forgeScenarios';

export type CoverageSummary = Record<CoverageCategory, { competencyCount: number; pageCount: number }>;

/** Counts each competency category independently, so one competency can contribute to several rows. */
export function summarizeCompetencyCoverage(input: {
	competencyIds: string[];
	documents: Array<CoverageSource & { type: string }>;
	assessments: CoverageSource[];
	forgeScenarios: CoverageSource[];
}): CoverageSummary {
	const valid = new Set(input.competencyIds);
	const categories: Record<CoverageCategory, CoverageSource[]> = {
		lessons: input.documents.filter((doc) => doc.type === 'lesson'),
		labs: input.documents.filter((doc) => doc.type === 'lab'),
		incidents: input.documents.filter((doc) => doc.type === 'incident'),
		practices: input.documents.filter((doc) => doc.type === 'practice'),
		assessments: input.assessments,
		forgeScenarios: input.forgeScenarios,
	};
	return Object.fromEntries(Object.entries(categories).map(([category, sources]) => [
		category,
		{
			competencyCount: new Set(sources.flatMap((source) => source.competencyIds).filter((id) => valid.has(id))).size,
			pageCount: sources.length,
		},
	])) as CoverageSummary;
}
