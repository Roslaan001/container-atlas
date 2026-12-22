import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createPortfolioSnapshot, normalizePortfolioUrl, parsePortfolioLinks, portfolioHtml, portfolioMarkdown, selectPortfolioItems } from '../src/portfolio.ts';

const base = {
	exportedAt: '2026-12-14T10:00:00.000Z',
	competencies: [
		{ id: 'eks.concepts.workloads', title: 'Explain Pods, Deployments and Services', state: 'practised' as const },
		{ id: 'eks.iam.pod-identity', title: 'Give pods AWS permissions with EKS Pod Identity', state: 'demonstrated' as const },
	],
	attempts: [{ assessmentId: 'eks-workloads', title: 'EKS workloads', version: 2, submittedAt: '2026-12-13T09:00:00.000Z', score: 80, passed: true, correctCount: 4, questionCount: 5 }],
	forgeAttempts: [{ scenarioId: 'k8s-crashloop', title: 'The service that keeps restarting', scenarioVersion: 1, submittedAt: '2026-12-13T09:30:00.000Z', score: 85, competencyIds: ['eks.diagnose.crashloop'] }],
	evidenceLinks: [{ label: 'Project', url: 'https://github.com/example/container-project' }],
};

describe('portfolio export', () => {
	test('normalizes HTTPS links and refuses credentials, query strings, and private infrastructure', () => {
		assert.equal(normalizePortfolioUrl('https://example.com/project').url, 'https://example.com/project');
		assert.equal(normalizePortfolioUrl('https://feast.dev/project').url, 'https://feast.dev/project');
		assert.equal(normalizePortfolioUrl('https://fdroid.org/repo').url, 'https://fdroid.org/repo');
		assert.equal(normalizePortfolioUrl('https://fc2.com/demo').url, 'https://fc2.com/demo');
		for (const url of [
			'http://example.com',
			'https://user:password@example.com',
			'https://example.com/project?token=secret',
			'https://127.0.0.1',
			'https://100.64.0.1',
			'https://10.0.0.4',
			'https://service.cluster.local',
			'https://internal.example.amazonaws.com',
			'https://[::1]',
			'https://[fc00::1]',
			'https://[fd00::1]',
			'https://[fe80::1]',
		]) assert.ok(normalizePortfolioUrl(url).error, `${url} should be rejected`);
	});
	test('parses evidence rows independently and enforces the maximum count', () => {
		const parsed = parsePortfolioLinks('Repo | https://github.com/example/repo\nmissing separator\nInternal | https://10.2.3.4');
		assert.equal(parsed.links.length, 1);
		assert.equal(parsed.errors.length, 2);
		assert.equal(parsePortfolioLinks(Array.from({ length: 51 }, (_, index) => `Link ${index} | https://example.com/${index}`).join('\n')).errors.length, 1);
	});
	test('marks progress as self-reported and exports assessment summaries without answer data', () => {
		const snapshot = createPortfolioSnapshot({ ...base, githubProfile: 'https://github.com/example' });
		assert.equal(snapshot.version, 3);
		assert.match(snapshot.verificationNotice, /not independently verify/i);
		assert.equal(snapshot.knowledgeAssessmentAttempts[0].title, 'EKS workloads');
		assert.equal('answers' in snapshot.knowledgeAssessmentAttempts[0], false);
		assert.equal(snapshot.forgeScenarioAttempts[0].score, 85);
		assert.equal('commands' in snapshot.forgeScenarioAttempts[0], false);
		assert.match(snapshot.verificationNotice, /deterministic simulations/i);
		const markdown = portfolioMarkdown(snapshot);
		assert.match(markdown, /Practised \(learner-reported\)/);
		assert.match(markdown, /Demonstrated \(self-reported, not independently verified\)/);
		assert.match(markdown, /review this file and every link/i);
		assert.match(markdown, /Forge simulation history/);
		assert.match(markdown, /simulation score 85\/100/);
		assert.match(markdown, /Practical activity evidence/);
		assert.match(markdown, /\]\(<https:\/\/github\.com\/example\/container-project>\)/);
	});
	test('exports practical activity notes and public artifacts with self-reported provenance', () => {
		const activityEvidence = [{
			id: 'activity-1', competencyId: 'docker.security.non-root', competencyTitle: 'Run containers without root',
			activityPath: '/practices/container-isolation/', activityTitle: 'Container isolation', criteria: ['Run as a non-root user'],
			note: 'Confirmed UID 10001 and read-only root filesystem.', publicUrl: 'https://github.com/example/container-project',
			recordedAt: '2026-12-14T10:00:00.000Z', provenance: 'learner-reported' as const,
		}];
		const snapshot = createPortfolioSnapshot({ ...base, activityEvidence });
		assert.deepEqual(snapshot.practicalActivityEvidence, activityEvidence);
		assert.match(portfolioMarkdown(snapshot), /Container isolation.*learner-reported/);
		assert.match(portfolioMarkdown(snapshot), /Criteria practised: Run as a non\\-root user/);
		assert.match(portfolioMarkdown(snapshot), /Learner note: Confirmed UID 10001/);
		const html = portfolioHtml(snapshot);
		assert.match(html, /Learner-reported activity/i);
		assert.match(html, /Public artifact/);
	});
	test('keeps portfolio snapshots limited to the records selected by the learner', () => {
		const selectedCompetencies = selectPortfolioItems(base.competencies, new Set(['eks.iam.pod-identity']), (item) => item.id);
		const selectedAttempts = selectPortfolioItems(base.attempts, new Set<string>(), (item) => item.assessmentId);
		const activityRecords = [
			{ id: 'one', competencyId: 'docker.security.non-root', competencyTitle: 'Non-root', activityPath: '/practice/one/', activityTitle: 'One', criteria: [], note: '', recordedAt: base.exportedAt, provenance: 'learner-reported' as const },
			{ id: 'two', competencyId: 'docker.security.readonly', competencyTitle: 'Read-only', activityPath: '/practice/two/', activityTitle: 'Two', criteria: [], note: '', recordedAt: base.exportedAt, provenance: 'learner-reported' as const },
		];
		const selectedActivity = selectPortfolioItems(activityRecords, new Set(['two']), (item) => item.id);
		const snapshot = createPortfolioSnapshot({
			...base,
			competencies: selectedCompetencies,
			attempts: selectedAttempts,
			forgeAttempts: [],
			activityEvidence: selectedActivity,
			evidenceLinks: [],
		});
		assert.deepEqual(snapshot.competencies.map(({ id }) => id), ['eks.iam.pod-identity']);
		assert.deepEqual(snapshot.knowledgeAssessmentAttempts, []);
		assert.deepEqual(snapshot.forgeScenarioAttempts, []);
		assert.deepEqual(snapshot.practicalActivityEvidence.map(({ id }) => id), ['two']);
		assert.deepEqual(snapshot.evidenceLinks, []);
	});
	test('rejects non-GitHub profile URLs and malformed assessment records', () => {
		assert.throws(() => createPortfolioSnapshot({ ...base, githubProfile: 'https://example.com/user' }), /github\.com/i);
		assert.throws(() => createPortfolioSnapshot({ ...base, attempts: [{ ...base.attempts[0], score: 120 }] }), /assessment history entry is invalid/i);
		assert.throws(() => createPortfolioSnapshot({ ...base, forgeAttempts: [{ ...base.forgeAttempts[0], score: 120 }] }), /Forge simulation history entry is invalid/i);
		assert.throws(() => createPortfolioSnapshot({ ...base, activityEvidence: [{ id: 'bad', competencyId: 'x', competencyTitle: 'x', activityPath: '/p/', activityTitle: 'p', criteria: [], note: '', recordedAt: base.exportedAt, provenance: 'verified' as never }] }), /practical activity evidence entry is invalid/i);
		assert.throws(() => createPortfolioSnapshot({ ...base, activityEvidence: [{ id: 'bad', competencyId: 'x', competencyTitle: 'x', activityPath: '/p/', activityTitle: 'p', criteria: [], note: '', publicUrl: 'https://10.0.0.3/private', recordedAt: base.exportedAt, provenance: 'learner-reported' }] }), /private or AWS infrastructure/i);
	});
	test('creates a self-contained HTML portfolio with accurate status and sharing disclosures', () => {
		const html = portfolioHtml(createPortfolioSnapshot({ ...base, displayName: 'A Learner' }));
		assert.match(html, /<!doctype html>/i);
		assert.match(html, /Practised \(learner-reported\)/);
		assert.match(html, /Demonstrated \(self-reported, not independently verified\)/);
		assert.match(html, /cannot revoke copies after they are shared/i);
		assert.match(html, /Forge simulation history/);
		assert.match(html, /Simulation results do not establish practical competence/);
		assert.match(html, /Practical activity evidence/);
		assert.match(html, /Content-Security-Policy/);
		assert.match(html, /rel="noopener noreferrer"/);
		assert.doesNotMatch(html, /<script\b|<link\b|<img\b/i);
	});
	test('escapes learner-provided HTML and omits invalid links from a directly constructed snapshot', () => {
		const snapshot = createPortfolioSnapshot({
			...base,
			displayName: '<img src=x onerror=alert(1)>',
			activityEvidence: [{ id: 'activity-xss', competencyId: 'docker.security.non-root', competencyTitle: 'Non-root', activityPath: '/practice/isolation/', activityTitle: 'Isolation', criteria: ['Use <script>'], note: '<script>alert(2)</script>', publicUrl: 'https://github.com/example/project', recordedAt: base.exportedAt, provenance: 'learner-reported' }],
			evidenceLinks: [{ label: '<script>alert(1)</script>', url: 'https://github.com/example/container-project' }],
		});
		const html = portfolioHtml({
			...snapshot,
			evidenceLinks: [...snapshot.evidenceLinks, { label: 'Private endpoint', url: 'https://10.0.0.4/admin' }],
		});
		assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
		assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
		assert.match(html, /&lt;script&gt;alert\(2\)&lt;\/script&gt;/);
		assert.doesNotMatch(html, /<img\b|<script\b|Private endpoint/);
	});
});
