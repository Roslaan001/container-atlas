// Who may start a sandbox session, and when. Pure functions so they can be tested without a Worker.
// The limits are the ones recorded in docs/adr/0004-hosted-sandbox.md.

export const LIMITS = {
	sessionMinutes: 60,
	perUserPerDay: 3,
	/** Beta: spread the monthly budget across more people. */
	perUserPer30Days: 5,
	cooldownMinutes: 10,
	minGithubAccountAgeDays: 90,
	/** Refuse new sessions once actual spend reaches this share of the monthly budget. */
	budgetStopRatio: 0.9,
} as const;

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

export interface PastSession {
	started_at: number;
	ended_at: number | null;
}

export interface Budget {
	actual: number;
	limit: number;
}

export interface EligibilityInput {
	now: number;
	githubCreatedAt: string;
	/** This user's sessions that started in the last 30 days. */
	recent: PastSession[];
	/** GitHub login, checked against the beta tester list. */
	login: string;
	/** Closed beta: only these logins (lower case) may start sessions. Empty means open to everyone eligible. */
	testers: string[];
	/** Sessions started by anyone in the last 24 hours. */
	sessionsToday: number;
	dailyCap: number;
	/** null when the budget couldn't be read: refuse rather than guess. */
	budget: Budget | null;
}

export type Eligibility = { ok: true } | { ok: false; reason: string };

export function eligibility(i: EligibilityInput): Eligibility {
	const created = Date.parse(i.githubCreatedAt);
	if (Number.isNaN(created) || i.now - created < LIMITS.minGithubAccountAgeDays * DAY) {
		return { ok: false, reason: `Sandbox sessions need a GitHub account at least ${LIMITS.minGithubAccountAgeDays} days old. This keeps out throwaway accounts.` };
	}
	if (i.testers.length > 0 && !i.testers.includes(i.login.toLowerCase())) {
		return { ok: false, reason: 'The sandbox is in a closed beta. Ask to join on the Container Atlas GitHub repository.' };
	}
	if (i.recent.some((s) => s.ended_at === null)) {
		return { ok: false, reason: 'You already have a session running.' };
	}
	const today = i.recent.filter((s) => i.now - s.started_at < DAY);
	if (today.length >= LIMITS.perUserPerDay) {
		const oldest = Math.min(...today.map((s) => s.started_at));
		return { ok: false, reason: `You've used your ${LIMITS.perUserPerDay} sessions for today. The next one is available ${until(oldest + DAY - i.now)}.` };
	}
	const month = i.recent.filter((s) => i.now - s.started_at < 30 * DAY);
	if (month.length >= LIMITS.perUserPer30Days) {
		const oldest = Math.min(...month.map((s) => s.started_at));
		return { ok: false, reason: `During the beta, each person gets ${LIMITS.perUserPer30Days} sessions every 30 days. Your next one is available ${until(oldest + 30 * DAY - i.now)}.` };
	}
	const lastEnd = Math.max(0, ...i.recent.map((s) => s.ended_at ?? 0));
	if (i.now - lastEnd < LIMITS.cooldownMinutes * MINUTE) {
		return { ok: false, reason: `Your last session's account is still being cleaned. Try again ${until(lastEnd + LIMITS.cooldownMinutes * MINUTE - i.now)}.` };
	}
	if (i.sessionsToday >= i.dailyCap) {
		return { ok: false, reason: 'The sandbox has reached its limit of sessions for today. Please try again tomorrow.' };
	}
	if (!i.budget) {
		return { ok: false, reason: "The sandbox couldn't check its budget just now, so it isn't starting new sessions. Please try again shortly." };
	}
	if (i.budget.actual >= i.budget.limit * LIMITS.budgetStopRatio) {
		return { ok: false, reason: "The sandbox has used this month's budget. It reopens on the 1st." };
	}
	return { ok: true };
}

function until(ms: number): string {
	const minutes = Math.max(1, Math.ceil(ms / MINUTE));
	if (minutes < 60) return `in ${minutes} minute${minutes === 1 ? '' : 's'}`;
	const hours = Math.ceil(minutes / 60);
	if (hours < 48) return `in about ${hours} hour${hours === 1 ? '' : 's'}`;
	return `in about ${Math.ceil(hours / 24)} days`;
}

/** Credentials for the rest of the session, never past its end. STS needs at least 15 minutes. */
export function credentialSeconds(now: number, expiresAt: number): number {
	return Math.min(LIMITS.sessionMinutes * 60, Math.max(900, Math.floor((expiresAt - now) / 1000)));
}

/** An STS role session name from a GitHub login: [\w+=,.@-], at most 64 characters. */
export function roleSessionName(login: string): string {
	return `gh-${login.replace(/[^\w+=,.@-]/g, '-')}`.slice(0, 64);
}

/** The CIDR for a security group rule from a client IP, or null if it isn't an IP address. */
export function ipRule(ip: string): { cidr: string; v6: boolean } | null {
	if (/^(\d{1,3})(\.\d{1,3}){3}$/.test(ip) && ip.split('.').every((o) => Number(o) <= 255)) return { cidr: `${ip}/32`, v6: false };
	if (/^[0-9a-f:]+$/i.test(ip) && ip.includes(':')) return { cidr: `${ip}/128`, v6: true };
	return null;
}

/** Forms post only from this origin, including same-origin form navigations that send Origin: null. */
export function isSameOriginPost(headers: Pick<Headers, 'get'>, expectedOrigin: string): boolean {
	const origin = headers.get('origin');
	return origin === expectedOrigin || (origin === 'null'
		&& headers.get('sec-fetch-site') === 'same-origin'
		&& headers.get('sec-fetch-mode') === 'navigate'
		&& headers.get('sec-fetch-dest') === 'document');
}
