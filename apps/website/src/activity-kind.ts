export type ActivityKind = 'lesson' | 'local-lab' | 'aws-lab' | 'browser-lab' | 'capstone' | 'practice' | 'incident';

export const ACTIVITY_KIND_LABEL: Record<ActivityKind, string> = {
	lesson: 'Lesson completion',
	'local-lab': 'Local lab completion',
	'aws-lab': 'AWS lab completion',
	'browser-lab': 'Browser lab completion',
	capstone: 'Capstone activity',
	practice: 'Practice activity',
	incident: 'Incident investigation',
};

export function activityKind(atlas: { type: string; environment: string }, title: string): ActivityKind | undefined {
	if (atlas.type === 'lab') {
		return atlas.environment === 'aws' ? 'aws-lab' : atlas.environment === 'local' ? 'local-lab' : 'browser-lab';
	}
	if (atlas.type === 'practice' && /^capstone:/i.test(title)) return 'capstone';
	if (atlas.type === 'lesson' || atlas.type === 'practice' || atlas.type === 'incident') return atlas.type;
}
