import { ACTIVITY_KIND_LABEL, type ActivityKind } from './activity-kind.ts';
import type { AssessmentAttempt } from './assessment-attempts';
import type { State } from './progress';

export type PortfolioCompetency = { id: string; title: string; state: State };
export type PortfolioAssessmentAttempt = AssessmentAttempt & { title: string };
export type PortfolioForgeAttempt = { scenarioId: string; title: string; scenarioVersion: number; submittedAt: string; score: number; competencyIds: string[] };
export type PortfolioActivityEvidence = {
	id: string;
	competencyId: string;
	competencyTitle: string;
	activityPath: string;
	activityTitle: string;
	kind?: ActivityKind;
	criteria: string[];
	note: string;
	publicUrl?: string;
	recordedAt: string;
	provenance: 'learner-reported';
};
export type PortfolioEvidenceLink = { label: string; url: string };

export type PortfolioSnapshotInput = {
	displayName?: string;
	githubProfile?: string;
	exportedAt: string;
	competencies: PortfolioCompetency[];
	attempts: PortfolioAssessmentAttempt[];
	forgeAttempts: PortfolioForgeAttempt[];
	activityEvidence?: PortfolioActivityEvidence[];
	evidenceLinks: PortfolioEvidenceLink[];
};

export type PortfolioSnapshot = {
	format: 'container-atlas-engineering-portfolio';
	version: 3;
	exportedAt: string;
	identity: { displayName?: string; githubProfile?: string };
	competencies: PortfolioCompetency[];
	knowledgeAssessmentAttempts: PortfolioAssessmentAttempt[];
	forgeScenarioAttempts: PortfolioForgeAttempt[];
	practicalActivityEvidence: PortfolioActivityEvidence[];
	evidenceLinks: PortfolioEvidenceLink[];
	verificationNotice: string;
};

/** Keeps only the records the learner selected for a shareable export. */
export function selectPortfolioItems<T>(items: readonly T[], selectedKeys: ReadonlySet<string>, keyOf: (item: T) => string): T[] {
	return items.filter((item) => selectedKeys.has(keyOf(item)));
}

const SITE_ORIGIN = 'https://container-atlas.amplify.app';
const activityPathPattern = /^\/(?:[a-z0-9][a-z0-9.-]*\/)+$/;
const activityLabel = (kind?: ActivityKind) => kind ? ACTIVITY_KIND_LABEL[kind] : 'Activity completion';
const activityLink = (path: string) => activityPathPattern.test(path) ? new URL(path, SITE_ORIGIN).href : '';

const STATE_LABEL: Record<State, string> = {
	'not-started': 'Not started',
	learning: 'Learning',
	practised: 'Practised (learner-reported)',
	demonstrated: 'Demonstrated (self-reported, not independently verified)',
};

const trimText = (value: string, max = 160) =>
	value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

function isPrivateHost(hostname: string): boolean {
	const host = hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
	if (
		host === 'localhost' ||
		host.endsWith('.localhost') ||
		host.endsWith('.local') ||
		host.endsWith('.internal') ||
		host.endsWith('.amazonaws.com') ||
		(host.includes(':') && (
			host === '::1' ||
			host.startsWith('fc') ||
			host.startsWith('fd') ||
			/^fe[89ab]/.test(host)
		))
	) return true;

	const octets = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)?.slice(1).map(Number);
	if (!octets || octets.some((part) => part > 255)) return false;
	const [a, b] = octets;
	return (
		a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) ||
		(a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
		(a === 192 && (b === 0 || b === 168)) || (a === 198 && (b === 18 || b === 19)) || a >= 224
	);
}

/** Accepts public HTTPS links only; rejects signed URLs and common private infrastructure endpoints. */
export function normalizePortfolioUrl(value: string): { url?: string; error?: string } {
	const raw = value.trim();
	if (!raw) return { error: 'Enter a URL.' };
	let parsed: URL;
	try {
		parsed = new URL(raw);
	} catch {
		return { error: 'Enter a complete URL beginning with https://.' };
	}
	if (parsed.protocol !== 'https:') return { error: 'Only HTTPS links can be included.' };
	if (parsed.username || parsed.password) return { error: 'Links must not contain embedded credentials.' };
	if (parsed.search || parsed.hash) return { error: 'Remove query strings and fragments before sharing a link.' };
	if (isPrivateHost(parsed.hostname)) return { error: 'This looks like a private or AWS infrastructure endpoint. Use a public project link instead.' };
	if (parsed.hostname.includes(':')) {
		return { error: 'Use a public DNS hostname instead of an IPv6 address.' };
	}
	return { url: parsed.toString() };
}

/** Parses one public evidence link per line: `Label | https://example.com/project`. */
export function parsePortfolioLinks(text: string): { links: PortfolioEvidenceLink[]; errors: string[] } {
	const links: PortfolioEvidenceLink[] = [];
	const errors: string[] = [];
	const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
	if (lines.length > 50) return { links: [], errors: ['Add no more than 50 evidence links.'] };
	for (const [index, line] of lines.entries()) {
		const separator = line.indexOf('|');
		if (separator < 1) {
			errors.push(`Line ${index + 1}: use “Label | https://example.com”.`);
			continue;
		}
		const label = trimText(line.slice(0, separator), 120);
		if (!label) {
			errors.push(`Line ${index + 1}: add a short label.`);
			continue;
		}
		const result = normalizePortfolioUrl(line.slice(separator + 1));
		if (!result.url) {
			errors.push(`Line ${index + 1}: ${result.error}`);
			continue;
		}
		links.push({ label, url: result.url });
	}
	return { links, errors };
}

export function createPortfolioSnapshot(input: PortfolioSnapshotInput): PortfolioSnapshot {
	const identity: PortfolioSnapshot['identity'] = {};
	const displayName = input.displayName ? trimText(input.displayName, 100) : '';
	if (displayName) identity.displayName = displayName;
	if (input.githubProfile?.trim()) {
		const profile = normalizePortfolioUrl(input.githubProfile);
		if (!profile.url || new URL(profile.url).hostname.toLowerCase() !== 'github.com') {
			throw new Error(profile.error ?? 'Use a public https://github.com/ profile URL.');
		}
		identity.githubProfile = profile.url;
	}
	if (!Number.isFinite(Date.parse(input.exportedAt))) throw new Error('The export date is invalid.');
	if (input.competencies.length > 1000 || input.attempts.length > 1000 || input.forgeAttempts.length > 100 || (input.activityEvidence?.length ?? 0) > 500 || input.evidenceLinks.length > 50) {
		throw new Error('This portfolio contains more entries than the export supports.');
	}
	const evidenceLinks = input.evidenceLinks.map((link) => {
		const label = trimText(link.label, 120);
		const url = normalizePortfolioUrl(link.url);
		if (!label || !url.url) throw new Error(url.error ?? 'Every evidence link needs a label.');
		return { label, url: url.url };
	});
	const competencies = input.competencies.map((item) => {
		const id = trimText(item.id, 160);
		const title = trimText(item.title, 200);
		if (!id || !title || !(item.state in STATE_LABEL)) throw new Error('A competency entry is invalid.');
		return { id, title, state: item.state };
	});
	const attempts = input.attempts.map((item) => {
		const title = trimText(item.title, 200);
		if (
			!title || !item.assessmentId || !Number.isInteger(item.version) || item.version < 1 ||
			!Number.isFinite(Date.parse(item.submittedAt)) || !Number.isInteger(item.score) || item.score < 0 || item.score > 100 ||
			!Number.isInteger(item.correctCount) || !Number.isInteger(item.questionCount) || item.questionCount < 1 ||
			item.correctCount < 0 || item.correctCount > item.questionCount || typeof item.passed !== 'boolean'
		) throw new Error('An assessment history entry is invalid.');
		return { ...item, assessmentId: trimText(item.assessmentId, 160), title };
	});
	const forgeAttempts = input.forgeAttempts.map((item) => {
		const title = trimText(item.title, 200);
		const scenarioId = trimText(item.scenarioId, 100);
		if (!title || !scenarioId || !Number.isInteger(item.scenarioVersion) || item.scenarioVersion < 1 ||
			!Number.isFinite(Date.parse(item.submittedAt)) || !Number.isInteger(item.score) || item.score < 0 || item.score > 100 ||
			!Array.isArray(item.competencyIds) || item.competencyIds.length > 20 || item.competencyIds.some((id) => !trimText(id, 160))) {
			throw new Error('A Forge simulation history entry is invalid.');
		}
		return { scenarioId, title, scenarioVersion: item.scenarioVersion, submittedAt: new Date(item.submittedAt).toISOString(), score: item.score, competencyIds: item.competencyIds.map((id) => trimText(id, 160)) };
	});
	const activityEvidence = (input.activityEvidence ?? []).map((item) => {
		if (!item || typeof item !== 'object' || typeof item.id !== 'string' || typeof item.competencyId !== 'string' ||
			typeof item.competencyTitle !== 'string' || typeof item.activityPath !== 'string' || typeof item.activityTitle !== 'string' ||
			typeof item.note !== 'string' || typeof item.recordedAt !== 'string' ||
			(item.publicUrl !== undefined && typeof item.publicUrl !== 'string')) {
			throw new Error('A practical activity evidence entry is invalid.');
		}
		const id = trimText(item.id, 100);
		const competencyId = trimText(item.competencyId, 160);
		const competencyTitle = trimText(item.competencyTitle, 200);
		const activityPath = trimText(item.activityPath, 300);
		const activityTitle = trimText(item.activityTitle, 200);
		const note = trimText(item.note, 1000);
		if (!id || !competencyId || !competencyTitle || !activityLink(activityPath) || !activityTitle ||
			!Number.isFinite(Date.parse(item.recordedAt)) || item.provenance !== 'learner-reported' || (item.kind !== undefined && !Object.hasOwn(ACTIVITY_KIND_LABEL, item.kind)) || !Array.isArray(item.criteria) || item.criteria.length > 50 ||
			item.criteria.some((criterion) => typeof criterion !== 'string' || !trimText(criterion, 500))) {
			throw new Error('A practical activity evidence entry is invalid.');
		}
		let publicUrl: string | undefined;
		if (item.publicUrl) {
			const url = normalizePortfolioUrl(item.publicUrl);
			if (!url.url) throw new Error(url.error ?? 'A practical activity artifact link is invalid.');
			publicUrl = url.url;
		}
		return {
			id, competencyId, competencyTitle, activityPath, activityTitle,
			...(item.kind ? { kind: item.kind } : {}),
			criteria: item.criteria.map((criterion) => trimText(criterion, 500)), note,
			...(publicUrl ? { publicUrl } : {}),
			recordedAt: new Date(item.recordedAt).toISOString(),
			provenance: 'learner-reported' as const,
		};
	});
	return {
		format: 'container-atlas-engineering-portfolio',
		version: 3,
		exportedAt: new Date(input.exportedAt).toISOString(),
		identity,
		competencies,
		knowledgeAssessmentAttempts: attempts,
		forgeScenarioAttempts: forgeAttempts,
		practicalActivityEvidence: activityEvidence,
		evidenceLinks,
		verificationNotice:
			'Container Atlas does not independently verify this export. Competency progress and completion records are learner-reported. Knowledge results are browser-stored study summaries. External project links are learner-supplied. Forge results come from deterministic simulations and do not establish practical competence or constitute certification.',
	};
}

const escapeMarkdown = (value: string) => value.replace(/[\\`*_{}\[\]()#+.!|>~-]/g, '\\$&');

export function portfolioMarkdown(snapshot: PortfolioSnapshot): string {
	const name = snapshot.identity.displayName || 'Container Atlas learner';
	const lines = [
		`# Engineering portfolio: ${escapeMarkdown(name)}`,
		'',
		`Exported ${snapshot.exportedAt.slice(0, 10)} from Container Atlas.`,
	];
	if (snapshot.identity.githubProfile) lines.push('', `GitHub: <${snapshot.identity.githubProfile}>`);
	lines.push('', '## Competency progress', '');
	if (snapshot.competencies.length) {
		for (const item of snapshot.competencies) lines.push(`- **${escapeMarkdown(item.title)}** (${escapeMarkdown(item.id)}) — ${STATE_LABEL[item.state]}`);
	} else lines.push('No competency progress was selected for this export.');
	lines.push('', '## Knowledge assessment history', '');
	if (snapshot.knowledgeAssessmentAttempts.length) {
		for (const item of snapshot.knowledgeAssessmentAttempts) {
			lines.push(`- **${escapeMarkdown(item.title)}** — ${item.score}% (${item.correctCount}/${item.questionCount}), ${item.passed ? 'passed' : 'not passed'}, version ${item.version}, ${item.submittedAt.slice(0, 10)}`);
		}
	} else lines.push('No knowledge assessment attempts were selected for this export.');
	lines.push('', '## Forge simulation history', '');
	if (snapshot.forgeScenarioAttempts.length) {
		for (const item of snapshot.forgeScenarioAttempts) lines.push(`- **${escapeMarkdown(item.title)}** — simulation score ${item.score}/100, scenario version ${item.scenarioVersion}, ${item.submittedAt.slice(0, 10)}. Competencies: ${item.competencyIds.map(escapeMarkdown).join(', ')}`);
	} else lines.push('No Forge simulation attempts were selected for this export.');
	lines.push('', '## Learning activity evidence', '');
	if (snapshot.practicalActivityEvidence.length) {
		for (const item of snapshot.practicalActivityEvidence) {
			lines.push(`- **${escapeMarkdown(item.activityTitle)}** — ${escapeMarkdown(item.competencyTitle)} (${escapeMarkdown(item.competencyId)}), ${activityLabel(item.kind)}, learner-reported, ${item.recordedAt.slice(0, 10)}.`);
			const activityUrl = activityLink(item.activityPath);
			if (activityUrl) lines.push(`  - Container Atlas activity: <${activityUrl}>`);
			if (item.criteria.length) lines.push(`  - Criteria practised: ${item.criteria.map(escapeMarkdown).join('; ')}`);
			if (item.note) lines.push(`  - Learner note: ${escapeMarkdown(item.note)}`);
			const publicUrl = item.publicUrl ? normalizePortfolioUrl(item.publicUrl).url : undefined;
			if (publicUrl) lines.push(`  - Public artifact: <${publicUrl}>`);
		}
	} else lines.push('No learning activity evidence was selected for this export.');
	lines.push('', '## Evidence links', '');
	if (snapshot.evidenceLinks.length) {
		for (const item of snapshot.evidenceLinks) lines.push(`- [${escapeMarkdown(item.label)}](<${item.url}>)`);
	} else lines.push('No additional evidence links were included.');
	lines.push('', `> ${snapshot.verificationNotice}`, '', 'Review this file and every link before sharing it.');
	return `${lines.join('\n')}\n`;
}

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (character) => ({
	'&': '&amp;',
	'<': '&lt;',
	'>': '&gt;',
	'"': '&quot;',
	"'": '&#39;',
})[character]!);

/** Produces a standalone, script-free HTML document suitable for a learner-reviewed download. */
export function portfolioHtml(snapshot: PortfolioSnapshot): string {
	const name = escapeHtml(snapshot.identity.displayName || 'Container Atlas learner');
	const github = snapshot.identity.githubProfile
		? normalizePortfolioUrl(snapshot.identity.githubProfile).url
		: undefined;
	const competencyRows = snapshot.competencies.map((item) =>
		`<li><strong>${escapeHtml(item.title)}</strong> <code>${escapeHtml(item.id)}</code><span>${escapeHtml(STATE_LABEL[item.state])}</span></li>`,
	).join('\n');
	const attemptRows = snapshot.knowledgeAssessmentAttempts.map((item) =>
		`<li><strong>${escapeHtml(item.title)}</strong><span>${item.score}% (${item.correctCount}/${item.questionCount}), ${item.passed ? 'passed' : 'not passed'}</span><span>Version ${item.version}; ${escapeHtml(item.submittedAt.slice(0, 10))}</span></li>`,
	).join('\n');
	const forgeRows = snapshot.forgeScenarioAttempts.map((item) =>
		`<li><strong>${escapeHtml(item.title)}</strong><span>Simulation score ${item.score}/100; scenario version ${item.scenarioVersion}; ${escapeHtml(item.submittedAt.slice(0, 10))}</span><span>Competencies: ${item.competencyIds.map(escapeHtml).join(', ')}</span></li>`,
	).join('\n');
	const activityRows = snapshot.practicalActivityEvidence.map((item) => {
		const criteria = item.criteria.length ? `<span>Criteria practised: ${item.criteria.map(escapeHtml).join('; ')}</span>` : '';
		const note = item.note ? `<span>Learner note: ${escapeHtml(item.note)}</span>` : '';
		const publicUrl = item.publicUrl ? normalizePortfolioUrl(item.publicUrl).url : undefined;
		const activityUrl = activityLink(item.activityPath);
		const activityAnchor = activityUrl ? `<a href="${escapeHtml(activityUrl)}">${escapeHtml(item.activityTitle)}</a>` : escapeHtml(item.activityTitle);
		const link = publicUrl ? `<a href="${escapeHtml(publicUrl)}" target="_blank" rel="noopener noreferrer">Public artifact</a>` : '';
		return `<li><strong>${activityAnchor}</strong><span>${escapeHtml(item.competencyTitle)} <code>${escapeHtml(item.competencyId)}</code></span><span>${escapeHtml(activityLabel(item.kind))}; learner-reported; ${escapeHtml(item.recordedAt.slice(0, 10))}</span>${criteria}${note}${link}</li>`;
	}).join('\n');
	const evidenceRows = snapshot.evidenceLinks.flatMap((item) => {
		const url = normalizePortfolioUrl(item.url).url;
		return url
			? [`<li><a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.label)}</a></li>`]
			: [];
	}).join('\n');
	const sections = [
		`<section><h2>Competency progress</h2>${competencyRows ? `<ul>${competencyRows}</ul>` : '<p>No competency progress was selected.</p>'}</section>`,
		`<section><h2>Knowledge assessment history</h2>${attemptRows ? `<ul>${attemptRows}</ul>` : '<p>No knowledge assessment attempts were selected.</p>'}</section>`,
		`<section><h2>Forge simulation history</h2><p>Simulation results do not establish practical competence.</p>${forgeRows ? `<ul>${forgeRows}</ul>` : '<p>No Forge simulation attempts were selected.</p>'}</section>`,
		`<section><h2>Learning activity evidence</h2><p>These activity records are learner-reported and do not establish independent verification.</p>${activityRows ? `<ul>${activityRows}</ul>` : '<p>No learning activity evidence was selected.</p>'}</section>`,
		`<section><h2>Evidence links</h2>${evidenceRows ? `<ul>${evidenceRows}</ul>` : '<p>No evidence links were included.</p>'}</section>`,
	].join('\n');
	const identity = github
		? `<p><a href="${escapeHtml(github)}" target="_blank" rel="noopener noreferrer">GitHub profile</a></p>`
		: '';
	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>Engineering portfolio: ${name}</title>
<style>
:root { color-scheme: light dark; font: 16px/1.55 system-ui, sans-serif; }
body { max-width: 52rem; margin: 0 auto; padding: 2rem 1.25rem; }
h1, h2 { line-height: 1.2; }
li { margin-block: .65rem; }
li span { display: block; color: color-mix(in srgb, CanvasText 72%, Canvas); }
code { overflow-wrap: anywhere; }
.notice { border-inline-start: .25rem solid #b36b00; padding: .75rem 1rem; background: color-mix(in srgb, CanvasText 7%, Canvas); }
footer { margin-block-start: 2rem; border-top: 1px solid #8888; padding-top: 1rem; font-size: .9rem; }
</style>
</head>
<body>
<main>
<header><h1>Engineering portfolio: ${name}</h1><p>Exported ${escapeHtml(snapshot.exportedAt.slice(0, 10))} from Container Atlas.</p>${identity}</header>
${sections}
<p class="notice">${escapeHtml(snapshot.verificationNotice)}</p>
</main>
<footer>Review every detail before sharing. This downloaded file is a copy; Container Atlas cannot revoke copies after they are shared. Do not include private repositories, credentials, infrastructure details, or confidential work.</footer>
</body>
</html>
`;
}
