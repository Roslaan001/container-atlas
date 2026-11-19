import { defineCollection, reference } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { docsSchema } from '@astrojs/starlight/schema';
import { competencyLoader } from './loaders/competencies';

// All content lives in the top-level `content/` directory so contributors never
// need to touch the website app. See docs/adr/0003-competency-graph.md.
const CONTENT = new URL('../../../content/', import.meta.url);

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
	'ecs',
	'eks',
	'lambda',
	'batch',
	'elastic-beanstalk',
	'rosa',
	'security',
	'finops',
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
		aws_region: z.string().optional(),
		references: z
			.array(z.object({ title: z.string(), url: z.url() }))
			.default([]),
		known_limitations: z.array(z.string()).default([]),
		/** Incidents only: how the evidence shown on the page was produced. */
		evidence_source: z
			.enum(['reproduced-local', 'reproduced-aws', 'documented'])
			.optional(),
	})
	.superRefine((m, ctx) => {
		if (m.status === 'aws-verified' && (m.environment !== 'aws' || !m.aws_region || m.tested_with.length === 0)) {
			ctx.addIssue({
				code: 'custom',
				message: 'status "aws-verified" requires environment: aws, aws_region and tested_with',
			});
		}
		if (m.status === 'locally-tested' && m.tested_with.length === 0) {
			ctx.addIssue({ code: 'custom', message: 'status "locally-tested" requires tested_with' });
		}
		if (m.type === 'incident' && !m.evidence_source) {
			ctx.addIssue({ code: 'custom', message: 'incidents must declare evidence_source' });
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
		}),
	}),
};
