// Competency and lab integrity, checked on the source files (no build needed). The built-site tests check the
// same things in the generated pages.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { parse } from 'yaml';
import { SECTION, SERVICE_OF_SECTION } from '../src/lab-services.ts';
import { DOCS, ROOT, competencies, pages, published } from './helpers.ts';
import { scenarios } from '../src/forge/scenarios.ts';

const comps = competencies();
const ids = new Set(comps.map((c) => c.id));
const domains = new Set(comps.map((c) => c.domain));

test('Forge scenario versions and competency references resolve to the canonical competency graph', () => {
	const scenarioIds = new Set<string>();
	for (const scenario of scenarios) {
		assert.ok(!scenarioIds.has(scenario.id), `duplicate Forge scenario ${scenario.id}`);
		scenarioIds.add(scenario.id);
		assert.ok(Number.isInteger(scenario.version) && scenario.version >= 1, `${scenario.id} needs an explicit positive version`);
		const competencyIds = new Set<string>();
		for (const competency of scenario.competencies) {
			assert.ok(ids.has(competency.id), `${scenario.id} references unknown competency ${competency.id}`);
			assert.ok(!competencyIds.has(competency.id), `${scenario.id} repeats competency ${competency.id}`);
			competencyIds.add(competency.id);
		}
	}
});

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
	test('Linux isolation competency maps to its lesson and local practice with evidence criteria', () => {
		const competency = comps.find((c) => c.id === 'foundations.container.isolation-controls');
		assert.ok(competency, 'Linux container isolation competency exists');
		assert.deepEqual(competency.related_lessons, ['foundations/container-isolation-controls']);
		assert.ok(competency.assessment_criteria?.length, 'the outcome has observable assessment criteria');
		const lesson = pages().find((p) => p.url === '/foundations/container-isolation-controls/');
		const practice = pages().find((p) => p.url === '/practices/container-isolation-controls/');
		assert.ok(lesson?.fm.atlas?.competencies.includes(competency.id), 'the lesson maps to the competency');
		assert.ok(practice?.fm.atlas?.competencies.includes(competency.id), 'the practice maps to the competency');
		assert.equal(practice?.fm.atlas?.environment, 'local');
		assert.match(practice?.body ?? '', /does not change a competency to independently demonstrated/i);
	});
	test('local container isolation practice tests non-root identity and read-only runtime behavior', () => {
		const id = 'security.runtime.non-root';
		const competency = comps.find((candidate) => candidate.id === id);
		const practice = pages().find((page) => page.url === '/practices/container-isolation-controls/');
		assert.ok(competency, 'non-root runtime competency exists');
		assert.ok(competency.assessment_criteria?.length, 'the competency has observable assessment criteria');
		assert.ok(practice?.fm.atlas?.competencies.includes(id), 'the practice maps to the competency');
		assert.equal(practice?.fm.atlas?.environment, 'local');
		assert.match(practice?.body ?? '', /--user 0:0 --read-only/);
		assert.match(practice?.body ?? '', /--user 10001:10001 --read-only/);
		assert.match(practice?.body ?? '', /explicit tmpfs write succeeded/);
		assert.match(practice?.body ?? '', /does not prove OpenShift.*configuration/i);
	});
	test('local network path practice provides evidence for the container connectivity competency', () => {
		const id = 'foundations.networking.basics';
		const competency = comps.find((candidate) => candidate.id === id);
		const practice = pages().find((page) => page.url === '/practices/local-container-network-path/');
		assert.ok(competency, 'container connectivity competency exists');
		assert.ok(competency.related_lessons?.includes('foundations/dns-http-tls'));
		assert.ok(competency.assessment_criteria?.length, 'the competency has observable criteria');
		assert.ok(practice?.fm.atlas?.competencies.includes(id), 'the practice maps to the competency');
		assert.equal(practice?.fm.atlas?.assessment?.evaluation, 'self-assessed');
		assert.match(practice?.body ?? '', /atlas-no-such-host\.invalid/);
		assert.match(practice?.body ?? '', /wrong port/);
		const subnetCompetency = comps.find((candidate) => candidate.id === 'foundations.networking.ip-subnets');
		assert.ok(subnetCompetency?.assessment_criteria?.length, 'subnet competency has observable criteria');
		assert.ok(practice?.fm.atlas?.competencies.includes('foundations.networking.ip-subnets'), 'the practice maps to the subnet competency');
		assert.match(practice?.body ?? '', /grep atlas-web \/etc\/hosts/);
		assert.match(practice?.body ?? '', /ipaddress\.ip_network/);
		assert.match(practice?.body ?? '', /RFC 1918/);
		assert.match(practice?.body ?? '', /does not mark a competency as independently demonstrated/i);
	});
	test('resource and scaling competencies map to practical content and observable criteria', () => {
		const activityById: Record<string, string[]> = {
			'foundations.resources.memory-limits': ['/practices/eks-requests-limits/'],
			'foundations.resources.cpu-throttling': ['/practices/container-performance-load-test/', '/practices/eks-requests-limits/'],
			'foundations.performance.load-testing': ['/practices/container-performance-load-test/'],
			'ecs.resources.task-memory': ['/ecs/task-memory/', '/fargate/task-sizing-lab/'],
			'ecs.autoscaling.target-tracking': ['/practices/ecs-service-autoscaling/'],
			'ecs.capacity.ec2-providers': ['/ecs/ec2-capacity-provider-lab/'],
			'ecs.capacity.placement-strategies': ['/ecs/ec2-capacity-provider-lab/'],
			'eks.resources.requests-limits': ['/practices/eks-requests-limits/'],
			'eks.autoscaling.pods': ['/practices/eks-hpa-autoscaling/'],
			'finops.rightsizing.defaults': ['/ecs/task-memory/', '/practices/container-rightsizing/'],
		};
		const pageList = pages();
		for (const [id, urls] of Object.entries(activityById)) {
			const competency = comps.find((candidate) => candidate.id === id);
			assert.ok(competency, `${id} exists`);
			assert.ok(competency.related_lessons?.length, `${id} has a lesson mapping`);
			assert.ok(competency.assessment_criteria?.length, `${id} has observable assessment criteria`);
			for (const url of urls) {
				const activity = pageList.find((page) => page.url === url);
				assert.ok(activity, `${id} points to existing activity ${url}`);
				assert.ok(activity.fm.atlas?.competencies.includes(id), `${url} maps back to ${id}`);
			}
		}
		const rightsizingPractice = pageList.find((page) => page.url === '/practices/container-rightsizing/');
		assert.equal(rightsizingPractice?.fm.atlas?.environment, 'simulated');
		assert.equal(rightsizingPractice?.fm.atlas?.status, 'reviewed');
		assert.equal(rightsizingPractice?.fm.atlas?.review_mode, 'sole-maintainer');
		assert.deepEqual(rightsizingPractice?.fm.atlas?.reviewed_by, ['Roslaan001']);
		assert.equal(rightsizingPractice?.fm.atlas?.assessment?.evaluation, 'self-assessed');
		assert.match(rightsizingPractice?.body ?? '', /fictional planning index/i);
		assert.match(rightsizingPractice?.body ?? '', /creates no cloud resources/i);
		const ecsPractice = pageList.find((page) => page.url === '/practices/ecs-service-autoscaling/');
		const eksPractice = pageList.find((page) => page.url === '/practices/eks-hpa-autoscaling/');
		assert.equal(ecsPractice?.fm.atlas?.status, 'aws-verified', 'the AWS-run practice records its verified status');
		assert.deepEqual(ecsPractice?.fm.atlas?.verified_by, ['Roslaan001']);
		assert.ok(ecsPractice?.fm.atlas?.tested_with?.length, 'the AWS-run practice records tested versions');
		assert.equal(eksPractice?.fm.atlas?.status, 'aws-verified');
		assert.ok(eksPractice?.fm.atlas?.verified_by?.includes('Roslaan001'));
		assert.equal(ecsPractice?.fm.atlas?.assessment?.evaluation, 'self-assessed');
		assert.equal(eksPractice?.fm.atlas?.assessment?.evaluation, 'self-assessed');
		assert.equal(eksPractice?.fm.atlas?.aws_region, 'eu-west-2');
		assert.match(eksPractice?.body ?? '', /\{"name":"hpa-example","resources"/);
		assert.match(eksPractice?.body ?? '', /status\.phase.*Succeeded/);
	});
	test('every lesson is connected to at least one competency', () => {
		for (const p of pages().filter((p) => p.fm.atlas?.type === 'lesson')) {
			assert.ok((p.fm.atlas.competencies ?? []).length > 0, `${p.file} is not connected to the competency graph`);
		}
	});
	test('security competencies map to practical content, learning paths, and explicit criteria', () => {
		const mappedActivities: Record<string, string[]> = {
			'security.images.scan': ['/practices/ecr-scan-language-packages/'],
			'security.images.pin': ['/ecr/immutable-image-lab/', '/practices/ecr-immutable-tags/'],
			'security.supply-chain.verify': ['/practices/supply-chain-verification/', '/practices/aws-ecr-managed-signing/'],
			'security.supply-chain.enforce': ['/practices/container-image-admission/'],
			'security.iam.workload-roles': ['/security/secrets/', '/ecs/ecr-to-fargate-first-service/'],
			'security.iam.platform-roles': ['/elastic-beanstalk/standard-first-environment/'],
			'security.hosts.imdsv2': ['/elastic-beanstalk/standard-first-environment/'],
			'security.secrets.inject': ['/security/secrets/'],
			'security.runtime.non-root': ['/security/non-root/'],
		};
		const allPages = pages();
		for (const [id, urls] of Object.entries(mappedActivities)) {
			const competency = comps.find((candidate) => candidate.id === id);
			assert.ok(competency, `${id} exists`);
			assert.ok(competency.related_lessons?.length, `${id} has a related lesson`);
			assert.ok(competency.related_paths?.length, `${id} has a learning-path relationship`);
			assert.ok(Array.isArray(competency.related_labs), `${id} declares related labs, even when none exist`);
			assert.ok(competency.assessment_criteria?.length, `${id} has observable criteria`);
			for (const url of urls) {
				const activity = allPages.find((page) => page.url === url);
				assert.ok(activity, `${id} points to existing activity ${url}`);
				assert.ok(activity.fm.atlas?.competencies.includes(id), `${url} maps back to ${id}`);
			}
		}
		for (const url of [
			'/practices/ecr-scan-language-packages/',
			'/security/secrets/',
			'/security/non-root/',
			'/security/platform-roles-and-imdsv2/',
		]) {
			const page = allPages.find((candidate) => candidate.url === url);
			assert.equal((page?.fm.atlas?.assessment ?? page?.fm.atlas?.practice_rubric)?.evaluation, 'self-assessed', `${url} has a self-assessed contract`);
		}
		const iamCheck = parse(readFileSync(join(ROOT, 'content/assessments/ecs-iam-roles.yaml'), 'utf8')) as Record<string, any>;
		assert.ok(iamCheck.competencies.includes('security.iam.workload-roles'), 'ECS IAM assessment maps to workload-role security');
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
	test('the EKS Auto Mode practice is connected to every existing Kubernetes competency', () => {
		const ids = comps.filter((c) => c.domain === 'kubernetes').map((c) => c.id).sort();
		const lab = pages().find((p) => p.url === '/eks/kubernetes-competency-practice/');
		assert.ok(lab, 'EKS Kubernetes practice page exists');
		assert.equal(lab.fm.atlas?.type, 'lab');
		assert.equal(lab.fm.atlas?.lab?.tier, 'aws');
		assert.deepEqual([...lab.fm.atlas?.competencies ?? []].sort(), ids);
		for (const id of ids) {
			const competency = comps.find((c) => c.id === id);
			assert.ok(competency?.related_labs.includes('eks/kubernetes-competency-practice'), `${id} links back to the practice`);
		}
		assert.match(lab.body, /## Clean up/);
		assert.match(lab.body, /storage-class.yaml/);
		assert.match(lab.body, /scheduling-trap.yaml/);
	});
	test('every competency has at least one role, so it appears on a learning path', () => {
		for (const c of comps) assert.ok(c.roles?.length, `${c.id} has no roles`);
	});
});

test('incident operations capstone is a local, self-assessed end-to-end activity', () => {
	const capstone = pages().find((page) => page.url === '/practices/container-incident-operations-capstone/');
	assert.ok(capstone, 'incident operations capstone is present');
	assert.equal(capstone.fm.atlas?.type, 'practice');
	assert.equal(capstone.fm.atlas?.environment, 'local');
	assert.equal(capstone.fm.atlas?.assessment?.evaluation, 'self-assessed');
	assert.equal(capstone.fm.atlas?.assessment?.mode, 'scenario');
	assert.ok(capstone.fm.atlas?.competencies.includes('observability.slo.error-budgets'));
	assert.ok(capstone.fm.atlas?.competencies.includes('kubernetes.architecture.control-loops'));
	assert.match(capstone.body, /creates no AWS resources/i);
	assert.match(capstone.body, /Run the lab's cleanup and verification commands/i);
	assert.match(capstone.body, /plausible alternative diagnosis/i);
});

describe('curated learning paths and cross-layer relationships', () => {
	const dir = join(ROOT, 'content/learning-paths');
	const pathFiles = readdirSync(dir).filter((file) => file.endsWith('.yaml')).sort();
	const allPages = pages();
	const pageById = new Map(allPages.map((page) => [page.file.replace(/\.mdx?$/, ''), page]));
	const paths = pathFiles.map((file) => ({ file, data: parse(readFileSync(join(dir, file), 'utf8')) as Record<string, any> }));

	test('curated path IDs are unique, AWS-container focused, and have ordered milestones', () => {
		assert.ok(paths.length > 0, 'no curated learning path YAML files exist');
		const ids = new Set<string>();
		for (const { file, data } of paths) {
			const id = file.replace(/\.yaml$/, '');
			assert.ok(!ids.has(id), `duplicate learning path id ${id}`);
			ids.add(id);
			assert.ok(data.title && data.description && data.objective && data.audience, `${file} needs audience, objective, title, and description`);
			assert.ok(['beginner', 'intermediate', 'advanced', 'expert'].includes(data.level), `${file} has invalid level`);
			assert.ok(Array.isArray(data.competency_domains) && data.competency_domains.length > 0, `${file} must declare the competency domains that define this route`);
			for (const domain of data.competency_domains) assert.ok(domains.has(domain), `${file} has unknown competency domain ${domain}`);
			assert.ok(Array.isArray(data.milestones) && data.milestones.length > 0, `${file} needs milestones`);
			const milestoneIds = data.milestones.map((m: any) => m.id);
			assert.equal(new Set(milestoneIds).size, milestoneIds.length, `${file} has duplicate milestone IDs`);
		}
	});

	test('path steps reference existing, competency-connected pages and disclose their purpose and criteria', () => {
		for (const { file, data } of paths) {
			for (const milestone of data.milestones) {
				assert.ok(milestone.title && milestone.outcome, `${file} milestone ${milestone.id} needs an outcome`);
				for (const step of milestone.steps ?? []) {
					const page = pageById.get(typeof step.page === 'string' ? step.page : step.page?.id);
					assert.ok(page, `${file} milestone ${milestone.id} references missing page ${JSON.stringify(step.page)}`);
					assert.ok(page!.fm.draft !== true || data.draft === true, `${file} is visible but references hidden page ${page!.file}`);
					assert.ok(['lesson', 'concept', 'practice', 'lab', 'incident', 'reference'].includes(page!.fm.atlas?.type), `${file} references a non-learning page: ${page!.file}`);
					assert.ok((page!.fm.atlas?.competencies ?? []).some((ref: any) => data.competency_domains.includes(comps.find((c) => c.id === (typeof ref === 'string' ? ref : ref.id))?.domain)), `${file} page has no competency in its declared domains: ${page!.file}`);
					assert.ok(step.why?.trim(), `${file} step ${page!.file} does not explain why it belongs`);
					assert.ok(Array.isArray(step.success_criteria) && step.success_criteria.length > 0, `${file} step ${page!.file} lacks success criteria`);
					for (const ref of page!.fm.atlas.competencies) assert.ok(ids.has(typeof ref === 'string' ? ref : ref.id), `${page!.file} references an unknown competency`);
				}
			}
		}
	});

	test('competency prerequisites appear earlier in a curated path or are declared as entry prerequisites', () => {
		for (const { file, data } of paths) {
			const declared = new Set<string>((data.prerequisites ?? []).map((ref: any) => typeof ref === 'string' ? ref : ref.id));
			const firstStep = new Map<string, number>();
			let position = 0;
			for (const milestone of data.milestones) for (const step of milestone.steps ?? []) {
				const page = pageById.get(typeof step.page === 'string' ? step.page : step.page?.id);
				for (const ref of page?.fm.atlas?.competencies ?? []) {
					const id = typeof ref === 'string' ? ref : ref.id;
					if (!data.competency_domains.includes(comps.find((entry) => entry.id === id)?.domain)) continue;
					if (!firstStep.has(id)) firstStep.set(id, position);
				}
				position++;
			}
			for (const [id, at] of firstStep) {
				const competency = comps.find((entry) => entry.id === id)!;
				for (const ref of competency.requires ?? []) {
					const prerequisite = typeof ref === 'string' ? ref : (ref as any).id;
					const prerequisiteAt = firstStep.get(prerequisite);
					assert.ok(declared.has(prerequisite) || (prerequisiteAt !== undefined && prerequisiteAt <= at), `${file}: ${id} requires ${prerequisite}, which is neither declared nor introduced in the same or an earlier step`);
				}
			}
		}
	});

	test('published engineering activities connect to competencies; typed assessments are well formed', () => {
		for (const page of allPages.filter((item) => published(item))) {
			const atlas = page.fm.atlas;
			if (['lab', 'incident'].includes(atlas?.type)) assert.ok(atlas.competencies?.length > 0, `${page.file} is a published ${atlas.type} without competency relationships`);
			if (!atlas?.assessment) continue;
			const assessment = atlas.assessment;
			assert.equal(atlas.type, 'practice', `${page.file}: assessments currently belong to practice pages`);
			assert.ok(['knowledge-check', 'scenario', 'practical'].includes(assessment.mode), `${page.file} has invalid assessment mode`);
			assert.ok(assessment.objective?.trim() && assessment.task?.trim(), `${page.file} assessment needs an objective and task`);
			assert.ok(assessment.acceptance_criteria?.length > 0, `${page.file} assessment needs acceptance criteria`);
			assert.ok(['answer', 'command-output', 'configuration', 'explanation'].includes(assessment.evidence), `${page.file} has invalid evidence type`);
			assert.equal(assessment.evaluation, 'self-assessed', `${page.file} uses an evaluation workflow not implemented yet`);
		}
		for (const page of allPages.filter((item) => item.fm.atlas?.practice_rubric)) {
			const rubric = page.fm.atlas.practice_rubric;
			assert.equal(page.fm.atlas.type, 'lesson', `${page.file}: practice_rubric currently belongs to lesson pages`);
			assert.equal(rubric.mode, 'practical', `${page.file} rubric must be practical`);
			assert.ok(rubric.objective?.trim() && rubric.task?.trim(), `${page.file} rubric needs an objective and task`);
			assert.ok(rubric.acceptance_criteria?.length, `${page.file} rubric needs acceptance criteria`);
			assert.equal(rubric.evaluation, 'self-assessed', `${page.file} rubric uses an evaluation workflow not implemented yet`);
		}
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
		assert.match(dockerfile, /console\.error\(r\.status/, 'failed health check logs HTTP status and URL for runtime evidence');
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
	test('DNS, HTTP and TLS practice maps to the existing networking competency with honest local evidence', () => {
		const id = 'foundations.networking.dns-http-tls';
		const competency = comps.find((candidate) => candidate.id === id);
		const lesson = pages().find((page) => page.url === '/foundations/dns-http-tls/');
		const practice = pages().find((page) => page.url === '/practices/dns-http-tls-diagnostics/');
		assert.ok(competency, 'the existing competency is reused');
		assert.ok(competency.assessment_criteria?.length, 'the competency has assessment criteria');
		assert.ok(lesson?.fm.atlas?.competencies.includes(id), 'the existing lesson maps to the competency');
		assert.ok(practice?.fm.atlas?.competencies.includes(id), 'the practice maps to the competency');
		assert.equal(practice?.fm.atlas?.environment, 'local');
		assert.equal(practice?.fm.atlas?.assessment?.evaluation, 'self-assessed');
		assert.match(practice?.body ?? '', /does not mark the related competencies as independently demonstrated/i);
		assert.match(practice?.body ?? '', /does not require Compose or a local image build/i);
		assert.match(practice?.body ?? '', /--cacert/);
		assert.match(practice?.body ?? '', /--cap-drop ALL/);
		assert.match(practice?.body ?? '', /no AWS resources/i);
	});
	test('the AWS capstone requires bounded capacity and scaling evidence', () => {
		const capstone = pages().find((p) => p.url === '/practices/container-atlas-capstone/');
		assert.ok(capstone, 'AWS container capstone page exists');
		for (const id of [
			'finops.rightsizing.defaults',
			'ecs.autoscaling.target-tracking',
			'eks.autoscaling.pods',
		]) {
			assert.ok(capstone.fm.atlas?.competencies.includes(id), `capstone maps to ${id}`);
		}
		assert.match(capstone.body, /\/practices\/container-rightsizing\//);
		assert.match(capstone.body, /\/practices\/ecs-service-autoscaling\//);
		assert.match(capstone.body, /\/practices\/eks-hpa-autoscaling\//);
		assert.match(capstone.body, /label it as simulated/i);
		assert.match(capstone.body, /cost ceiling/i);
		assert.match(capstone.body, /stop and rollback conditions/i);
		assert.match(capstone.body, /EKS node scaling as separate\s+claims/i);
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
		assert.equal(r.status, 1, `unexpected check status ${r.status}; stdout=${r.stdout}; stderr=${r.stderr}`);
		for (const s of ['AWS Lambda', 'AWS Batch', 'Elastic Beanstalk'])
			assert.match(`${r.stderr}\n${r.stdout}`, new RegExp(`says ${s} has no lab`), `status=${r.status} signal=${r.signal} error=${r.error?.message} stdout=${r.stdout} stderr=${r.stderr}`);
	});
	test('saying ROSA has no lab fails, because the existing-cluster lab is published', () => {
		const r = check((d) => append(d, 'ROSA has no lab yet.'));
		assert.equal(r.status, 1, `unexpected check status ${r.status}; stdout=${r.stdout}; stderr=${r.stderr}`);
		assert.match(`${r.stderr}\n${r.stdout}`, /says ROSA has no lab, but it has rosa\/first-application-lab\.mdx/, `status=${r.status} signal=${r.signal} error=${r.error?.message} stdout=${r.stdout} stderr=${r.stderr}`);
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
