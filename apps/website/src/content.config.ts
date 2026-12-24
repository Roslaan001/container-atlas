import { defineCollection, reference } from 'astro:content';
import { file, glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { fileURLToPath } from 'node:url';
import { docsSchema } from '@astrojs/starlight/schema';
import { competencyLoader } from './loaders/competencies';
import { CONTRIBUTOR_WORK_KINDS } from './contributor-work';

// All content lives in the top-level `content/` directory so contributors never
// need to touch the website app. See docs/adr/0003-competency-graph.md.
const CONTENT = new URL('../../../content/', import.meta.url);

/** GitHub usernames: letters, digits and single hyphens, at most 39 characters. */
const GITHUB_LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;

export const LEVELS = ['beginner', 'intermediate', 'advanced', 'expert'] as const;
export const ROLES = [
	'developer',
	'devops',
	'sre',
	'platform',
	'architect',
	'security',
	'finops',
] as const;
export const DOMAINS = [
	'foundations',
	'docker',
	'kubernetes',
	'ecs',
	'eks',
	'fargate',
	'lambda',
	'batch',
	'elastic-beanstalk',
	'rosa',
	'ecr',
	'security',
	'finops',
	'networking',
	'observability',
	'architecture',
] as const;

/**
 * Content status. Ordered from least to most trusted.
 * `aws-verified` may only be used when the content was exercised in a real AWS account.
 */
export const STATUSES = [
	'draft',
	'reviewed',
	'locally-tested',
	'aws-verified',
	'needs-revalidation',
] as const;

export const CONTENT_TYPES = [
	'concept', // explanation, no hands-on component
	'lesson', // explanation with hands-on steps
	'practice', // a best practice: why, trade-offs, how to check, what breaks without it
	'incident', // investigation exercise built from reproduced evidence
	'lab', // guided build in a local or AWS environment
	'case-study', // an architecture decision walk-through
	'reference', // cheat sheets, tables, glossaries
	'meta', // pages about the project itself
] as const;

/**
 * Lab metadata. Required on every page with `type: lab`. The rules for AWS labs encode the
 * lab safety standard (content/docs/about/lab-safety.md): no AWS lab without a priced cost
 * disclosure, a resource inventory, the permissions it needs and a way to verify cleanup.
 */
const labMeta = z
	.object({
		/** `sandbox`: the project's hosted 60-minute AWS sessions (docs/adr/0004-hosted-sandbox.md). No cost to the learner. */
		tier: z.enum(['browser', 'local', 'aws', 'sandbox']),
		duration_minutes: z.number().int().positive(),
		cost: z
			.object({
				/** Plain-language estimate for completing the lab in the stated duration. */
				estimate: z.string(),
				/** What the lab's resources cost per hour if the learner forgets to clean up. */
				hourly_if_left_running_usd: z.number().nonnegative(),
				region: z.string(),
				priced_on: z.coerce.date(),
				drivers: z.array(z.string()).min(1),
			})
			.optional(),
		prerequisites: z.array(z.string().min(1)).min(1),
		permissions: z.array(z.string()).default([]),
		resources: z.array(z.string()).default([]),
		cleanup: z
			.object({
				automated: z.boolean(),
				verify_command: z.string().optional(),
			})
			.optional(),
	})
	.superRefine((l, ctx) => {
		if (l.tier !== 'aws') return;
		if (!l.cost) ctx.addIssue({ code: 'custom', message: 'AWS labs must declare lab.cost' });
		if (l.resources.length === 0) ctx.addIssue({ code: 'custom', message: 'AWS labs must list lab.resources' });
		if (l.permissions.length === 0) ctx.addIssue({ code: 'custom', message: 'AWS labs must list lab.permissions' });
		if (!l.cleanup?.verify_command) {
			ctx.addIssue({ code: 'custom', message: 'AWS labs must give lab.cleanup.verify_command' });
		}
	});

/** A small, typed practical assessment embedded in an existing practice page. */
const assessmentMeta = z.object({
	mode: z.enum(['knowledge-check', 'scenario', 'practical']),
	objective: z.string().min(1),
	task: z.string().min(1),
	acceptance_criteria: z.array(z.string().min(1)).min(1),
	evidence: z.enum(['answer', 'command-output', 'configuration', 'explanation']),
	// Expand only when an automated or human-review workflow exists in the product.
	evaluation: z.literal('self-assessed'),
});

/** Low-stakes knowledge checks are separate from self-assessed practice rubrics and competency progress. */
const knowledgeQuestion = z
	.object({
		id: z.string().regex(/^[a-z0-9-]+$/),
		type: z.enum(['multiple-choice', 'multiple-select']),
		prompt: z.string().min(1),
		options: z.array(z.object({ id: z.string().regex(/^[a-z0-9-]+$/), text: z.string().min(1) })).min(2),
		correct_options: z.array(z.string().min(1)).min(1),
		explanation: z.string().min(1),
		competencies: z.array(reference('competencies')).default([]),
		remediation: z.array(reference('docs')).default([]),
	})
	.superRefine((q, ctx) => {
		const optionIds = q.options.map((option) => option.id);
		if (new Set(optionIds).size !== optionIds.length) {
			ctx.addIssue({ code: 'custom', message: 'question option IDs must be unique' });
		}
		if (new Set(q.correct_options).size !== q.correct_options.length) {
			ctx.addIssue({ code: 'custom', message: 'correct_options must not contain duplicates' });
		}
		if (q.correct_options.some((id) => !optionIds.includes(id))) {
			ctx.addIssue({ code: 'custom', message: 'correct_options must reference an option in this question' });
		}
		if (q.type === 'multiple-choice' && q.correct_options.length !== 1) {
			ctx.addIssue({ code: 'custom', message: 'multiple-choice questions must have exactly one correct option' });
		}
		if (q.type === 'multiple-select' && q.correct_options.length < 2) {
			ctx.addIssue({ code: 'custom', message: 'multiple-select questions must have at least two correct options' });
		}
	});

const knowledgeAssessment = z
	.object({
		version: z.number().int().positive(),
		title: z.string().min(1),
		description: z.string().min(1),
		category: z.literal('knowledge'),
		topics: z.array(z.string().trim().min(1)).min(1),
		difficulty: z.enum(LEVELS),
		duration_minutes: z.number().int().positive(),
		passing_score: z.number().int().min(0).max(100),
		prerequisites: z.array(reference('docs')).default([]),
		competencies: z.array(reference('competencies')).min(1),
		questions: z.array(knowledgeQuestion).min(1),
	})
	.superRefine((assessment, ctx) => {
		const mapped = new Set(assessment.competencies.map(({ id }) => id));
		for (const question of assessment.questions) {
			if (question.competencies.some(({ id }) => !mapped.has(id))) {
				ctx.addIssue({ code: 'custom', message: `question "${question.id}" refers to a competency outside the assessment` });
			}
		}
		const ids = assessment.questions.map((question) => question.id);
		if (new Set(ids).size !== ids.length) {
			ctx.addIssue({ code: 'custom', message: 'question IDs must be unique within an assessment' });
		}
	});

const atlasMeta = z
	.object({
		type: z.enum(CONTENT_TYPES),
		status: z.enum(STATUSES),
		last_reviewed: z.coerce.date(),
		level: z.enum(LEVELS).optional(),
		competencies: z.array(reference('competencies')).default([]),
		/** Where commands, logs and errors on the page came from. Required for incidents and labs. */
		environment: z
			.enum(['conceptual', 'simulated', 'local', 'aws'])
			.default('conceptual'),
		tested_with: z.array(z.string()).default([]),
		/** GitHub logins (listed in content/contributors.yaml) of who checked the page against its
		 *  references. Required for status "reviewed". */
		reviewed_by: z.array(z.string().regex(GITHUB_LOGIN, 'use a GitHub login')).default([]),
		/** Independent review is preferred; sole-maintainer is an explicit fallback when only one maintainer is registered. */
		review_mode: z.enum(['independent', 'sole-maintainer']).default('independent'),
		/** GitHub logins of who ran it: in AWS for "aws-verified", locally for "locally-tested". Required for both. */
		verified_by: z.array(z.string().regex(GITHUB_LOGIN, 'use a GitHub login')).default([]),
		aws_region: z.string().optional(),
		/** Recorded executions, distinct from editor review and cost pricing dates. */
		execution_evidence: z.array(z.object({
			path: z.string().regex(/^(?:evidence|labs)\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/, 'link a captured record under evidence/ or labs/'),
			date: z.coerce.date(),
		})).default([]),
		references: z
			.array(z.object({ title: z.string(), url: z.url() }))
			.default([]),
		known_limitations: z.array(z.string()).default([]),
		/** Incidents only: how the evidence shown on the page was produced. */
		evidence_source: z
			.enum(['reproduced-local', 'reproduced-aws', 'documented'])
			.optional(),
		/** Services the page covers (incidents and practices; service overviews list pages by it), and,
		 *  for incidents, the symptoms a reader would search for.
		 *  The Incident Library tables are built from these. Inline `code` is allowed. */
		services: z.array(z.string()).default([]),
		symptoms: z.array(z.string()).default([]),
		lab: labMeta.optional(),
		/** Structured assessment contract; public content is not a secure examination. */
		assessment: assessmentMeta.optional(),
		/** Optional self-assessment rubric attached to a lesson; it does not produce a scored attempt. */
		practice_rubric: assessmentMeta.optional(),
	})
	.superRefine((m, ctx) => {
		if (m.type === 'lab' && !m.lab) {
			ctx.addIssue({ code: 'custom', message: 'lab pages must declare a lab: block' });
		}
		if (m.lab?.cost && m.aws_region && m.lab.cost.region !== m.aws_region) {
			ctx.addIssue({ code: 'custom', message: 'lab.cost.region must match aws_region' });
		}
		if (m.status === 'aws-verified' && (m.environment !== 'aws' || !m.aws_region || m.tested_with.length === 0)) {
			ctx.addIssue({
				code: 'custom',
				message: 'status "aws-verified" requires environment: aws, aws_region and tested_with',
			});
		}
		if (m.status === 'reviewed' && m.reviewed_by.length === 0) {
			ctx.addIssue({ code: 'custom', message: 'status "reviewed" requires reviewed_by: who checked it' });
		}
		if (m.review_mode === 'sole-maintainer' && m.status !== 'reviewed') {
			ctx.addIssue({ code: 'custom', message: 'review_mode "sole-maintainer" requires status "reviewed"' });
		}
		if ((m.status === 'aws-verified' || m.status === 'locally-tested') && m.verified_by.length === 0) {
			ctx.addIssue({ code: 'custom', message: `status "${m.status}" requires verified_by: who ran it` });
		}
		if (m.execution_evidence.length > 0 && !['aws-verified', 'locally-tested', 'needs-revalidation'].includes(m.status)) {
			ctx.addIssue({ code: 'custom', message: 'execution_evidence documents a real local or AWS execution' });
		}
		if (m.status === 'locally-tested' && m.tested_with.length === 0) {
			ctx.addIssue({ code: 'custom', message: 'status "locally-tested" requires tested_with' });
		}
		if (m.type === 'incident' && !m.evidence_source) {
			ctx.addIssue({ code: 'custom', message: 'incidents must declare evidence_source' });
		}
		if (m.type === 'incident' && (m.services.length === 0 || m.symptoms.length === 0)) {
			ctx.addIssue({ code: 'custom', message: 'incidents must list services and symptoms (they build the Incident Library)' });
		}
		if (m.assessment && m.type !== 'practice') {
			ctx.addIssue({ code: 'custom', message: 'atlas.assessment is currently supported on practice pages only' });
		}
		if (['incident', 'lab', 'lesson', 'practice'].includes(m.type) && m.references.length === 0 && m.status !== 'draft') {
			ctx.addIssue({ code: 'custom', message: `${m.type} pages beyond draft need at least one reference` });
		}
	});

export const collections = {
	docs: defineCollection({
		loader: glob({
			base: new URL('docs/', CONTENT),
			pattern: '**/[^_]*.{md,mdx}',
		}),
		// `atlas` is optional here only because Starlight's generated pages (404, roadmap)
		// share this schema. scripts/check-content.mjs requires it on every file in content/docs.
		schema: docsSchema({ extend: z.object({ atlas: atlasMeta.optional() }) }),
	}),
	// Everyone credited on the site, keyed by GitHub login. See "Credit" in CONTRIBUTING.md.
	contributors: defineCollection({
		loader: file(fileURLToPath(new URL('contributors.yaml', CONTENT))),
		schema: z.object({
			id: z.string().regex(GITHUB_LOGIN, 'use the GitHub login as id'),
			name: z.string().min(1),
			/** Author names this person has used in Git commits, so their commits are credited to them. */
			git_names: z.array(z.string()).default([]),
			role: z.string().optional(),
			/** Contributions Git doesn't record, such as reporting an AWS change. */
			notes: z.array(z.string()).default([]),
			/** Accepted non-page contributions, each linked to its public merged PR or issue. */
			contributions: z.array(z.object({
				kind: z.enum(CONTRIBUTOR_WORK_KINDS),
				summary: z.string().trim().min(1).max(200),
				evidence_url: z.string().url().regex(/^https:\/\/github\.com\/Roslaan001\/container-atlas\/(?:pull|issues)\/\d+$/, 'link a public Container Atlas PR or issue'),
			})).default([]),
			/** Opt out: never shown on the site. */
			hidden: z.boolean().default(false),
		}),
	}),
	assessments: defineCollection({
		loader: glob({ base: new URL('assessments/', CONTENT), pattern: '*.yaml' }),
		schema: knowledgeAssessment,
	}),
	competencies: defineCollection({
		loader: competencyLoader(new URL('competencies/', CONTENT)),
		schema: z.object({
			id: z.string().regex(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/, 'use dotted kebab-case, e.g. ecs.task-role.configure'),
			title: z.string(),
			/** An observable outcome, phrased as something the learner can do. */
			outcome: z.string(),
			domain: z.enum(DOMAINS),
			level: z.enum(LEVELS),
			roles: z.array(z.enum(ROLES)).min(1),
			requires: z.array(reference('competencies')).default([]),
			/** Canonical lessons and learning outcomes connected to this competency. */
			related_lessons: z.array(z.string()).default([]),
			related_paths: z.array(z.string()).default([]),
			related_labs: z.array(z.string()).default([]),
			assessment_criteria: z.array(z.string()).default([]),
		}),
	}),
	learningPaths: defineCollection({
		loader: glob({ base: new URL('learning-paths/', CONTENT), pattern: '*.yaml' }),
		schema: z.object({
			title: z.string().min(1),
			description: z.string().min(1),
			objective: z.string().min(1),
			audience: z.string().min(1),
			level: z.enum(LEVELS),
			/** Domains represented by this route; unrelated competencies on shared lessons are not route outcomes. */
			competency_domains: z.array(z.enum(DOMAINS)).min(1),
			draft: z.boolean().default(false),
			status: z.enum(['draft', 'reviewed']).default('draft'),
			prerequisites: z.array(reference('competencies')).default([]),
			milestones: z.array(z.object({
				id: z.string().regex(/^[a-z0-9-]+$/),
				title: z.string().min(1),
				outcome: z.string().min(1),
				steps: z.array(z.object({
					page: reference('docs'),
					why: z.string().min(1),
					success_criteria: z.array(z.string().min(1)).min(1),
				})).min(1),
			})).min(1),
			references: z.array(z.object({ title: z.string().min(1), url: z.url() })).default([]),
		}),
	}),
};
