export const CONTENT_STATUS_LABEL: Readonly<Record<string, string>> = {
	draft: 'Draft',
	reviewed: 'Reviewed',
	'locally-tested': 'Locally tested',
	'aws-verified': 'AWS verified',
	'needs-revalidation': 'Needs revalidation',
};

export function contentStatusLabel(status: string) {
	return CONTENT_STATUS_LABEL[status] ?? status;
}
