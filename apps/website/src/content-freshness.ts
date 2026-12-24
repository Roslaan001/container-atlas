const REVIEW_WINDOW_DAYS: Readonly<Record<string, number>> = {
	'aws-verified': 180,
	'locally-tested': 365,
	reviewed: 365,
	draft: 180,
};

export function overdueReview(status: string, date: Date, now: number) {
	const window = REVIEW_WINDOW_DAYS[status];
	const days = Math.floor((now - date.getTime()) / 86_400_000);
	return window && days > window ? { days, window } : undefined;
}
