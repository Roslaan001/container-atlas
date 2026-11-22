export type CoverageType =
	| 'lesson'
	| 'lab'
	| 'incident'
	| 'practice'
	| 'concept'
	| 'reference'
	| 'decision-guide'
	| 'case-study'
	| 'planned';

export interface CompetencyPage {
	title: string;
	href: string;
	type: string;
	order?: number;
}

export interface CompetencyStatus {
	type: CoverageType;
	label: string;
	badge: string;
	primaryPage?: CompetencyPage;
	allPages: CompetencyPage[];
	isLessonBacked: boolean;
	isLabBacked: boolean;
	isIncidentOnly: boolean;
	isPlanned: boolean;
}

/**
 * Classifies a competency's available coverage based on published pages.
 *
 * Rules:
 * 1. A competency with a published lesson is lesson-backed (never marked planned).
 * 2. A competency with a lab (and no lesson) is recognized as having practical content.
 * 3. A competency with only an incident is identified as incident-based (partial coverage).
 * 4. A competency with only best practices or concepts is classified accordingly.
 * 5. A competency with zero published pages is marked planned.
 */
export function classifyCompetency(pages: CompetencyPage[] = []): CompetencyStatus {
	if (!pages || pages.length === 0) {
		return {
			type: 'planned',
			label: 'planned',
			badge: 'Planned',
			allPages: [],
			isLessonBacked: false,
			isLabBacked: false,
			isIncidentOnly: false,
			isPlanned: true,
		};
	}

	const types = new Set(pages.map((p) => p.type));

	// Order of preference for selecting the primary instructional page:
	// lesson -> lab -> practice -> incident -> concept -> decision-guide -> case-study -> reference
	const TYPE_PREFERENCE = [
		'lesson',
		'lab',
		'practice',
		'incident',
		'concept',
		'decision-guide',
		'case-study',
		'reference',
		'meta',
	];

	const sortedPages = [...pages].sort((a, b) => {
		const aIdx = TYPE_PREFERENCE.indexOf(a.type);
		const bIdx = TYPE_PREFERENCE.indexOf(b.type);
		const typeDiff = (aIdx === -1 ? 999 : aIdx) - (bIdx === -1 ? 999 : bIdx);
		if (typeDiff !== 0) return typeDiff;
		return (a.order ?? 999) - (b.order ?? 999);
	});

	const primaryPage = sortedPages[0];

	// Rule 1: Competency with a published lesson
	if (types.has('lesson')) {
		return {
			type: 'lesson',
			label: 'lesson',
			badge: 'Lesson',
			primaryPage,
			allPages: sortedPages,
			isLessonBacked: true,
			isLabBacked: types.has('lab'),
			isIncidentOnly: false,
			isPlanned: false,
		};
	}

	// Rule 2: Competency with a lab
	if (types.has('lab')) {
		return {
			type: 'lab',
			label: 'practical lab',
			badge: 'Lab',
			primaryPage,
			allPages: sortedPages,
			isLessonBacked: false,
			isLabBacked: true,
			isIncidentOnly: false,
			isPlanned: false,
		};
	}

	// Rule 3: Competency with only an incident (incident-based / partial coverage)
	if (types.has('incident') && !types.has('practice') && !types.has('concept')) {
		return {
			type: 'incident',
			label: 'incident-based (partial)',
			badge: 'Incident-based',
			primaryPage,
			allPages: sortedPages,
			isLessonBacked: false,
			isLabBacked: false,
			isIncidentOnly: true,
			isPlanned: false,
		};
	}

	// Rule 4: Competency with a practice
	if (types.has('practice')) {
		return {
			type: 'practice',
			label: types.has('incident') ? 'practice & incident' : 'practice',
			badge: 'Practice',
			primaryPage,
			allPages: sortedPages,
			isLessonBacked: false,
			isLabBacked: false,
			isIncidentOnly: false,
			isPlanned: false,
		};
	}

	// Rule 5: Competency with a concept
	if (types.has('concept')) {
		return {
			type: 'concept',
			label: 'concept',
			badge: 'Concept',
			primaryPage,
			allPages: sortedPages,
			isLessonBacked: false,
			isLabBacked: false,
			isIncidentOnly: false,
			isPlanned: false,
		};
	}

	return {
		type: primaryPage.type as CoverageType,
		label: primaryPage.type,
		badge: primaryPage.type.charAt(0).toUpperCase() + primaryPage.type.slice(1),
		primaryPage,
		allPages: sortedPages,
		isLessonBacked: false,
		isLabBacked: false,
		isIncidentOnly: false,
		isPlanned: false,
	};
}
