export const CONTENT_STATUS_LABEL: Readonly<Record<string, string>> = {
	draft: 'Draft',
	reviewed: 'Reviewed',
	'locally-tested': 'Locally tested',
	'aws-verified': 'AWS verified',
	'needs-revalidation': 'Needs revalidation',
};

export function contentStatusLabel(atlas: { status: string; review_mode?: string }) {
	return atlas.status === 'reviewed' && atlas.review_mode === 'sole-maintainer'
		? 'Maintainer reviewed'
		: CONTENT_STATUS_LABEL[atlas.status] ?? atlas.status;
}
