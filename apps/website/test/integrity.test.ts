// Competency and lab integrity, checked on the source files (no build needed). The built-site tests check the
// same things in the generated pages.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { SECTION, SERVICE_OF_SECTION } from '../src/lab-services.ts';
import { DOCS, ROOT, competencies, pages, published } from './helpers.ts';

const comps = competencies();
const ids = new Set(comps.map((c) => c.id));

describe('competencies', () => {
	test('every id is unique across all files', () => {
		const seen = new Map<string, string>();
		for (const c of comps) {
			assert.ok(!seen.has(c.id), `${c.id} is in both ${seen.get(c.id)} and ${c.file}`);
			seen.set(c.id, c.file);
		}
	});
	test('every id is lowercase and dotted, and starts with its own domain', () => {
		for (const c of comps) {
			assert.match(c.id, /^[a-z0-9-]+(\.[a-z0-9-]+)+$/, c.id);
			assert.ok(c.id.startsWith(`${c.domain}.`), `${c.id} is in domain ${c.domain}`);
		}
	});
	test('every prerequisite exists and none depends on itself', () => {
		for (const c of comps)
			for (const r of c.requires ?? []) {
				assert.ok(ids.has(r), `${c.id} requires unknown ${r}`);
				assert.notEqual(r, c.id, `${c.id} requires itself`);
			}
	});
	test('prerequisites have no cycles (learning paths need an order where prerequisites come first)', () => {
		const req = new Map(comps.map((c) => [c.id, c.requires ?? []]));
		const state = new Map<string, 'visiting' | 'done'>();
		const visit = (id: string, trail: string[]) => {
			if (state.get(id) === 'done') return;
			assert.notEqual(state.get(id), 'visiting', `cycle: ${[...trail, id].join(' -> ')}`);
			state.set(id, 'visiting');
			for (const r of req.get(id) ?? []) visit(r, [...trail, id]);
			state.set(id, 'done');
		};
		for (const c of comps) visit(c.id, []);
	});
	test('every page references only competencies that exist', () => {
		for (const p of pages()) for (const r of p.fm.atlas?.competencies ?? []) assert.ok(ids.has(r), `${p.file} references unknown competency ${r}`);
	});
	test('every lesson is connected to at least one competency', () => {
		for (const p of pages().filter((p) => p.fm.atlas?.type === 'lesson')) {
			assert.ok((p.fm.atlas.competencies ?? []).length > 0, `${p.file} is not connected to the competency graph`);
		}
	});
	test('beginner, Docker and Kubernetes competencies link their lesson, paths and evidence criteria', () => {
		const lessonPaths = new Set(pages().map((p) => p.file.replace(/\.mdx?$/, '')));
		const milestone = comps.filter((c) => c.domain === 'docker' || c.domain === 'kubernetes' || [
			'foundations.linux.admin', 'foundations.linux.scripting', 'foundations.networking.model',
			'foundations.networking.ip-subnets', 'foundations.networking.dns-http-tls', 'foundations.cloud.concepts',
			'foundations.aws.account-cli', 'foundations.aws.prepare-lab', 'foundations.aws.iam', 'foundations.aws.vpc',
			'foundations.aws.building-blocks', 'foundations.developer.git', 'foundations.developer.configuration',
			'foundations.application.architecture', 'foundations.linux.cli', 'foundations.linux.processes', 'foundations.linux.permissions',
		].includes(c.id));
		assert.ok(milestone.length >= 27, `expected the milestone's connected competencies, found ${milestone.length}`);
		for (const c of milestone) {
			assert.ok(c.related_lessons?.length, `${c.id} has no related lesson`);
			assert.ok(c.related_paths?.length, `${c.id} has no related learning path`);
			assert.ok(Array.isArray(c.related_labs), `${c.id} must declare related_labs (empty is valid)`);
			assert.ok(c.assessment_criteria?.length, `${c.id} has no assessment criteria`);
			for (const page of c.related_lessons) assert.ok(lessonPaths.has(page), `${c.id} points to missing lesson ${page}`);
		}
	});
	test('every competency has at least one role, so it appears on a learning path', () => {
		for (const c of comps) assert.ok(c.roles?.length, `${c.id} has no roles`);
	});
});

describe('labs', () => {
	const labs = pages().filter((p) => published(p) && p.fm.atlas?.type === 'lab');
	const labDirs = readdirSync(join(ROOT, 'labs'), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);

	test('there are published labs to check', () => assert.ok(labs.length >= 6, `only ${labs.length} published labs`));
	for (const p of labs) {
		describe(p.url, () => {
			const lab = p.fm.atlas.lab;
			test('has lab metadata', () => {
				assert.ok(lab, 'no atlas.lab block');
				assert.ok(['browser', 'local', 'aws', 'sandbox'].includes(lab.tier), `tier ${lab.tier}`);
				assert.ok(Number.isInteger(lab.duration_minutes) && lab.duration_minutes > 0, 'duration_minutes');
			});
			test('belongs to a known section, and to a service if its section is one', () => {
				assert.ok(p.section in SECTION, `section ${p.section} isn't in SECTION (lab-services.ts)`);
				// These sections contain cross-service or standalone labs, not one workload choice.
				if (!['foundations', 'sandbox', 'architecture', 'docker', 'ecr', 'fargate'].includes(p.section)) assert.ok(SERVICE_OF_SECTION[p.section], `section ${p.section} maps to no service`);
			});
			if (lab?.tier !== 'aws') return;
			test('links its download, and the download exists', () => {
				const links = [...p.body.matchAll(/\/lab-files\/([a-z0-9-]+)\.tar\.gz/g)].map((m) => m[1]);
				assert.ok(links.length, 'no /lab-files/<lab>.tar.gz link on the page');
				for (const d of new Set(links)) assert.ok(labDirs.includes(d), `/lab-files/${d}.tar.gz: there is no labs/${d}/`);
			});
			test('documents and automates cleanup', () => {
				assert.match(p.body, /^##+ .*clean ?up/im, 'no cleanup heading');
				assert.ok(lab.cleanup?.verify_command, 'no lab.cleanup.verify_command');
				assert.ok(lab.cost?.hourly_if_left_running_usd !== undefined, 'no lab.cost.hourly_if_left_running_usd');
				const dir = [...p.body.matchAll(/\/lab-files\/([a-z0-9-]+)\.tar\.gz/g)][0]?.[1];
				for (const f of ['cleanup.sh', 'verify-cleanup.sh']) assert.ok(dir && existsSync(join(ROOT, 'labs', dir, f)), `labs/${dir}/${f} is missing`);
			});
		});
	}
	test('every lab folder is linked from a page, including draft exercises', () => {
		const linked = new Set(pages().flatMap((p) => [
			...[...p.body.matchAll(/\/lab-files\/([a-z0-9-]+)\.tar\.gz/g)].map((m) => m[1]),
			...[...p.body.matchAll(/labs\/([a-z0-9-]+)\//g)].map((m) => m[1]),
		]));
		assert.ok(linked.size > 0, 'expected at least one lab download');
		for (const d of labDirs) assert.ok(linked.has(d), `labs/${d}/ is unreferenced by every page`);
		for (const d of linked) assert.ok(labDirs.includes(d), `/lab-files/${d}.tar.gz is linked but labs/${d}/ does not exist`);
	});
	test('the local Docker health lab has source files and maps to its existing competencies', () => {
		const lab = pages().find((p) => p.url === '/docker/local-container-health-lab/');
		assert.ok(lab, 'local Docker health lab page exists');
		assert.equal(lab.fm.atlas?.lab?.tier, 'local');
		assert.equal(lab.fm.atlas?.environment, 'local');
		assert.deepEqual(lab.fm.atlas?.competencies, ['docker.build.images', 'docker.run.diagnose']);
		assert.match(lab.body, /\/lab-files\/docker-health-check\.tar\.gz/);
		assert.match(lab.body, /## Clean up/);
		const source = join(ROOT, 'labs', 'docker-health-check');
		assert.ok(existsSync(join(source, 'Dockerfile')));
		assert.ok(existsSync(join(source, 'server.js')));
		const dockerfile = readFileSync(join(source, 'Dockerfile'), 'utf8');
		assert.match(dockerfile, /^USER node$/m, 'sample runs as the unprivileged node user');
		assert.match(dockerfile, /127\.0\.0\.1:8080\/ready/, 'failure is reproducible from the intentionally wrong path');
		for (const id of lab.fm.atlas?.competencies ?? []) {
			const competency = comps.find((c) => c.id === id);
			assert.ok(competency?.related_labs.includes('docker/local-container-health-lab'), `${id} links back to the lab`);
		}
	});
	test('local lab cleanup safely dispatches to Finch when selected', () => {
		const temp = mkdtempSync(join(tmpdir(), 'atlas-finch-cleanup-'));
		try {
			const bin = join(temp, 'bin');
			const calls = join(temp, 'calls.log');
			const lab = join(ROOT, 'labs', 'docker-health-check');
			const mock = join(bin, 'finch');
			mkdirSync(bin);
			writeFileSync(
				mock,
				'#!/bin/sh\nprintf "%s\\n" "$*" >> "$MOCK_CALLS"\ncase "$*" in *--format*) printf "docker-health-check\\n";; esac\n',
				{ mode: 0o755 },
			);
			const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, MOCK_CALLS: calls, CONTAINER_CLI: 'finch' };
			const cleanup = spawnSync('sh', [join(lab, 'cleanup.sh')], { encoding: 'utf8', env });
			assert.equal(cleanup.status, 0, cleanup.stderr);
			const invoked = readFileSync(calls, 'utf8');
			assert.match(invoked, /inspect --type container/);
			assert.match(invoked, /inspect --type image/);
			assert.match(invoked, /rm -f atlas-health-check-lab/);
			assert.match(invoked, /rmi atlas-health-check:broken/);
			assert.match(invoked, /rmi atlas-health-check:fixed/);
			writeFileSync(mock, '#!/bin/sh\nexit 1\n', { mode: 0o755 });
			const verify = spawnSync('sh', [join(lab, 'verify-cleanup.sh')], { encoding: 'utf8', env });
			assert.equal(verify.status, 0, verify.stderr);
			assert.match(verify.stdout, /resources are removed/);
		} finally {
			rmSync(temp, { recursive: true, force: true });
		}
	});
	test('the local container capstone reuses verified competency IDs and the existing lab', () => {
		const capstone = pages().find((p) => p.url === '/practices/local-container-foundations-capstone/');
		assert.ok(capstone, 'local container capstone page exists');
		assert.equal(capstone.fm.atlas?.type, 'practice');
		assert.equal(capstone.fm.atlas?.environment, 'local');
		assert.deepEqual(capstone.fm.atlas?.competencies, [
			'docker.architecture.cli',
			'docker.build.images',
			'docker.run.diagnose',
			'docker.security.optimize',
			'foundations.health.checks',
		]);
		assert.match(capstone.body, /\/docker\/local-container-health-lab\//);
		assert.match(capstone.body, /self-review rubric/i);
		assert.match(capstone.body, /not an independently verified result/);
		assert.match(capstone.body, /US\$0 cloud cost/);
	});
});

describe('regression: hand-written lab availability (the stale chooser bug)', () => {
	// The chooser once said Lambda, Batch and Elastic Beanstalk had no labs after their labs were published.
	// check-content must fail if any page says that again. Run it on a copy of the content with the sentence back.
	const check = (edit?: (dir: string) => void) => {
		const tmp = mkdtempSync(join(tmpdir(), 'atlas-docs-'));
		try {
			cpSync(DOCS, join(tmp, 'docs'), { recursive: true });
			edit?.(join(tmp, 'docs'));
			return spawnSync(process.execPath, [join(ROOT, 'scripts/check-content.mjs')], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, ATLAS_DOCS_DIR: join(tmp, 'docs') } });
		} finally {
			rmSync(tmp, { recursive: true, force: true });
		}
	};
	const append = (dir: string, text: string) => {
		const f = join(dir, 'architecture/choosing-a-service.mdx');
		writeFileSync(f, readFileSync(f, 'utf8') + `\n${text}\n`);
	};
	test('the unchanged content passes', () => {
		const r = check();
		assert.equal(r.status, 0, r.stderr);
	});
	test('"Lambda, AWS Batch and Elastic Beanstalk have no labs yet" fails, naming all three', () => {
		const r = check((d) => append(d, 'Lambda, AWS Batch and Elastic Beanstalk have no labs yet.'));
		assert.equal(r.status, 1);
		for (const s of ['AWS Lambda', 'AWS Batch', 'Elastic Beanstalk']) assert.match(`${r.stderr}\n${r.stdout}`, new RegExp(`says ${s} has no lab`));
	});
	test('saying ROSA has no lab fails, because the existing-cluster lab is published', () => {
		const r = check((d) => append(d, 'ROSA has no lab yet.'));
		assert.equal(r.status, 1);
		assert.match(`${r.stderr}\n${r.stdout}`, /says ROSA has no lab, but it has rosa\/first-application-lab\.mdx/);
	});
});

describe('ECS managed ingress and Gateway verification', () => {
	test('ECS architecture documentation covers Amazon ECS Gateway and hostSharedAlb', () => {
		const doc = readFileSync(join(DOCS, 'ecs/architecture.md'), 'utf8');
		assert.match(doc, /Amazon ECS Gateway/);
		assert.match(doc, /hostSharedAlb/);
		assert.match(doc, /create-gateway/);
		assert.match(doc, /create-express-gateway-service/);
		assert.match(doc, /gateway-connectors/);
	});
});
