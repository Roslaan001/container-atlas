import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, resolve, sep } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium, type Browser, type Page } from 'playwright-core';
import { scenarios, type Scenario } from '../../src/forge/scenarios.ts';
import { DIST } from '../helpers.ts';

const formats: Record<string, string> = {
	'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
	'.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp',
	'.ico': 'image/x-icon',
};
const originRoot = resolve(DIST);
const server = createServer(async (request, response) => {
	const { pathname } = new URL(request.url ?? '/', 'http://localhost');
	if (pathname === '/api/auth/status' || pathname === '/api/auth/config') {
		response.writeHead(200, { 'Content-Type': 'application/json' }).end('{"available":false}');
		return;
	}
	try {
		let path = resolve(originRoot, '.' + decodeURIComponent(pathname));
		if (path !== originRoot && !path.startsWith(originRoot + sep)) throw new Error('Invalid path');
		if ((await stat(path)).isDirectory()) path = join(path, 'index.html');
		const body = await readFile(path);
		response.writeHead(200, { 'Content-Type': formats[extname(path)] ?? 'application/octet-stream' }).end(body);
	} catch {
		if (!response.headersSent) response.writeHead(404, { 'Content-Type': formats['.html'] });
		response.end(await readFile(join(originRoot, '404.html')).catch(() => 'Not found'));
	}
});
let browser: Browser;
let origin: string;

before(async () => {
	await stat(join(originRoot, 'pagefind', 'pagefind.js'));
	await new Promise<void>((accept) => server.listen(0, '127.0.0.1', accept));
	origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	browser = await chromium.launch({ executablePath: process.env.ATLAS_CHROMIUM_PATH });
});

after(async () => {
	await browser?.close();
	server.closeAllConnections();
	await new Promise<void>((accept) => server.close(() => accept()));
});

async function visit(page: Page, path: string) {
	const response = await page.goto(origin + path);
	assert.equal(response?.status(), 200, path);
}

async function journey(name: string, run: (page: Page) => Promise<void>, viewport = { width: 1366, height: 900 }) {
	test(name, { timeout: 35_000 }, async () => {
		const context = await browser.newContext({ viewport, acceptDownloads: true });
		const page = await context.newPage();
		page.setDefaultTimeout(6000);
		const failures: string[] = [];
		page.on('pageerror', (error) => failures.push(error.stack ?? error.message));
		page.on('console', (message) => {
			if (message.type() === 'error' && message.location().url !== origin + '/unknown-container-atlas-route/') failures.push(`${message.text()} (${message.location().url})`);
		});
		try {
			await run(page);
			assert.deepEqual(failures, [], 'unexpected browser or console errors');
		} finally {
			await context.close();
		}
	});
}

function main(page: Page) { return page.getByRole('main'); }

async function simulation(page: Page, scenario: Scenario) {
	await visit(page, `/forge/scenarios/${scenario.id}/`);
	await main(page).getByRole('link', { name: 'Start the browser simulation' }).click();
	await page.getByRole('heading', { name: scenario.title, exact: true }).waitFor();
	assert.match(await page.locator('.sim-disclaimer').innerText(), /Simulated environment[\s\S]*No cloud resources are touched/);
	const finish = page.getByRole('button', { name: 'Complete assessment' });
	assert.ok(await finish.isDisabled());
	const evidenceTab = page.getByRole('tab', { name: 'Evidence' });
	await evidenceTab.focus();
	await page.keyboard.press('ArrowRight');
	assert.equal(await page.getByRole('tab', { name: 'Logs' }).getAttribute('aria-selected'), 'true');
	assert.equal(await page.evaluate(() => document.activeElement?.id), 'evidence-tab-logs');
	assert.ok(await page.getByRole('textbox', { name: 'Simulated terminal command' }).isVisible());

	const shell = async (command: string) => {
		await page.locator('#command-input').fill(command);
		await page.locator('#command-input').press('Enter');
	};
	await shell(scenario.commands[0]);
	await shell(scenario.commands[1]);
	await page.locator('.terminal-entry').first().waitFor();
	await page.getByRole('button', { name: 'Reveal hint' }).click();
	assert.match(await page.locator('.hint-box').innerText(), /1 of 2 used/);
	await page.getByRole('button', { name: 'Reveal next hint' }).click();
	assert.match(await page.locator('.hint-box').innerText(), /2 of 2 used/);
	assert.ok(await page.getByRole('button', { name: 'Reveal next hint' }).isDisabled());
	await page.locator('#diagnosis').selectOption({ label: scenario.diagnosisOptions[0] });
	await page.locator('#remediation').selectOption({ label: scenario.remediationOptions.at(-1) });
	for (const label of scenario.evidenceOptions.slice(0, 2)) await page.getByRole('checkbox', { name: label, exact: true }).check();
	await page.locator('#explanation').fill('The evidence identifies the failed configuration, and the proposed remediation addresses it directly.');
	await page.getByRole('button', { name: 'Submit diagnosis' }).click();
	assert.match(await page.locator('#form-feedback').innerText(), /leave the diagnosed cause in place/);
	await page.locator('#remediation').selectOption({ label: scenario.remediationOptions[0] });
	await page.getByRole('button', { name: 'Submit diagnosis' }).click();
	assert.match(await page.locator('#form-feedback').innerText(), /Supported remediation applied/);
	assert.ok(await finish.isDisabled());

	const checks: Record<string, string[]> = {
		'k8s-crashloop': ['kubectl get deployments'],
		'ecs-health-check': ['aws ecs describe-services'],
		'resource-exhaustion': ['atlas metrics memory'],
		'k8s-storage': ['kubectl get pods', 'kubectl rollout restart deployment/data-writer', 'kubectl exec'],
		'container-security': ['trivy image atlas-container-security:local', 'docker inspect atlas-container-security', 'curl -fsS http://127.0.0.1:8088/healthz'],
	};
	for (const [index, command] of checks[scenario.id].entries()) {
		assert.ok(await finish.isDisabled(), `verified too early before ${command}`);
		await shell(command);
		if (scenario.id === 'k8s-storage' && index === 0) await shell('kubectl exec');
	}
	await finish.click();
	await page.getByRole('heading', { name: 'Incident resolved.' }).waitFor();
	assert.match(await page.locator('.report-disclaimer').innerText(), /Attempt saved in this browser/);
	assert.equal(await page.locator('.score-ring strong').innerText(), '90', 'both disclosed hints apply the documented five-point penalty each');
	await page.getByRole('link', { name: 'Revisit related lessons and incidents' }).waitFor();
}

async function knowledgeAttempt(page: Page): Promise<number> {
	await visit(page, '/assessments/');
	await page.getByLabel('Filter by topic').selectOption('Docker');
	assert.equal(await main(page).locator('article:visible').count(), 1);
	await page.getByRole('link', { name: 'Containers, Docker and Linux', exact: true }).click();
	const article = page.locator('[data-assessment="containers-and-docker"]');
	const form = article.locator('form');
	await form.getByRole('button', { name: 'Submit answers' }).click();
	assert.match(await form.getByRole('status').innerText(), /Answer every question/);
	const payload = JSON.parse((await page.locator('#assessment-data').textContent()) ?? '[]') as Array<{ id: string; questions: Array<{ id: string; type: string; correct_options: string[]; options: Array<{ id: string }> }> }>;
	const assessmentData = payload.find((item) => item.id === 'containers-and-docker');
	assert.ok(assessmentData);
	const intentionallyMissed = new Set(['main-process', 'layers-and-secrets', 'memory-evidence']);
	for (const [index, question] of assessmentData.questions.entries()) {
		const selected = intentionallyMissed.has(question.id)
			? [question.options.find((option) => !question.correct_options.includes(option.id))?.id]
			: question.correct_options;
		assert.ok(selected.length > 0 && selected.every(Boolean), `${question.id} has an answer available for the browser test`);
		for (const optionId of selected) await form.locator('fieldset').nth(index).locator(`input[value="${optionId}"]`).check();
	}
	await form.getByRole('button', { name: 'Submit answers' }).click();
	const correctCount = assessmentData.questions.length - intentionallyMissed.size;
	const score = Math.round((correctCount / assessmentData.questions.length) * 100);
	assert.match(await form.getByRole('status').innerText(), new RegExp(`${score}% \\(${correctCount} of ${assessmentData.questions.length} correct\\)`));
	assert.match(await form.getByText('What to revisit').innerText(), /What to revisit/);
	await form.locator('[data-study-plan]').locator('a[href="/competencies/foundations.container.explain/"]').waitFor();
	await form.locator('[data-study-plan]').locator('a[href="/foundations/what-is-a-container/"]').waitFor();
	await page.reload();
	assert.match(await article.locator('.attempt-history li').first().innerText(), new RegExp(`${score}%`));
	return score;
}

await journey('A: beginner follows a lesson, records it, and continues to a dependent competency', async (page) => {
	await visit(page, '/');
	await main(page).getByRole('link', { name: 'Build your foundations' }).click();
	await main(page).getByRole('link', { name: 'See what a container really is' }).click();
	await main(page).getByRole('link', { name: 'What a container actually is' }).click();
	await main(page).getByRole('link', { name: /Record this activity for Explain what a container/i }).click();
	await page.waitForFunction(() => document.querySelector<HTMLSelectElement>('#evidence-activity')?.value === '/foundations/what-is-a-container/');
	await page.locator('#evidence-note').fill('I can explain the relationship between an image and the container process.');
	await page.locator('.evidence-confirm input').check();
	await page.getByRole('button', { name: 'Save activity record' }).click();
	assert.match(await page.locator('.evidence-message').innerText(), /saved as learner-reported/i);
	await visit(page, '/competencies/foundations.container.explain/');
	assert.equal(await page.locator('#competency-progress').inputValue(), 'learning');
	await page.locator('#competency-progress').selectOption('practised');
	await page.reload();
	assert.equal(await page.locator('#competency-progress').inputValue(), 'practised');
	const next = main(page).getByRole('heading', { name: 'Continue learning' }).locator('..').getByRole('link').first();
	await next.click();
	await main(page).getByRole('heading', { name: 'What to know first' }).waitFor();
});

await journey('B: ECS roadmap leads to a competency, lesson, lab, incident and Forge', async (page) => {
	await visit(page, '/');
	await main(page).getByRole('link', { name: 'Learn Amazon ECS', exact: true }).click();
	await main(page).locator('a[href="/roadmap/#ecs"]').first().click();
	await main(page).locator('a[href="/competencies/ecs.diagnose.health-checks/"]').first().click();
	const hrefs = await main(page).locator('a').evaluateAll((links) => links.map((link) => link.getAttribute('href')));
	for (const target of ['/ecs/troubleshooting/', '/ecs/ecr-to-fargate-first-service/', '/incidents/service-never-stable/', '/forge/scenarios/ecs-health-check/']) {
		assert.ok(hrefs.includes(target), target);
		await visit(page, target);
	}
});

await journey('C: incident evidence is interactive and points to related skills and Forge', async (page) => {
	await visit(page, '/incidents/exit-code-137/');
	await main(page).getByText(/Work through it step by step/).click();
	assert.ok(await main(page).locator('.inv-decide input').first().isDisabled());
	const flag = main(page).locator('.inv-open').first();
	await flag.click();
	assert.equal(await flag.getAttribute('aria-expanded'), 'true');
	await main(page).locator('.inv-body').first().waitFor();
	await main(page).locator('.inv-hint').click();
	await main(page).locator('.inv-hints li:visible').first().waitFor();
	await main(page).locator('a[href="/competencies/foundations.diagnose.oom/"]').first().waitFor();
	await main(page).locator('a[href="/forge/scenarios/resource-exhaustion/"]').first().click();
	await main(page).getByRole('link', { name: 'Start the browser simulation' }).waitFor();
});

await journey('D: assessment gives granular feedback and retains attempt history across refresh', knowledgeAttempt);

await journey('E: portfolio downloads retain selected evidence and its provenance', async (page) => {
	const knowledgeScore = await knowledgeAttempt(page);
	await simulation(page, scenarios[0]);
	const id = 'docker.build.images';
	await visit(page, `/roadmap/?evidence=${id}&activity=%2Fdocker%2Flocal-container-health-lab%2F#activity-evidence-title`);
	await page.locator('.evidence-criteria-options input').first().check();
	await page.locator('#evidence-note').fill('Compared the container’s health output before and after changing the probe.');
	await page.locator('#evidence-url').fill('https://github.com/example/learning-notes');
	await page.locator('.evidence-confirm input').check();
	await page.getByRole('button', { name: 'Save activity record' }).click();
	await visit(page, '/portfolio/');
	await page.locator('#portfolio-evidence').fill('Write-up | https://example.com/container-study');
	for (const name of ['portfolioCompetency', 'portfolioAttempt', 'portfolioForgeAttempt', 'portfolioActivity', 'reviewed']) {
		await page.locator(`input[name="${name}"]`).first().check();
	}
	await page.getByRole('button', { name: 'Prepare portfolio preview' }).click();
	for (const format of ['json', 'markdown', 'html']) {
		const [download] = await Promise.all([page.waitForEvent('download'), page.locator(`#download-${format}`).click()]);
		const data = await readFile((await download.path())!, 'utf8');
		assert.match(data, /learner-reported/i);
		assert.match(data, /https:\/\/example.com\/container-study/);
		if (format === 'json') {
			const snapshot = JSON.parse(data);
			assert.equal(snapshot.knowledgeAssessmentAttempts[0].score, knowledgeScore);
			assert.equal(snapshot.forgeScenarioAttempts[0].score, 90);
			assert.equal(snapshot.practicalActivityEvidence[0].kind, 'local-lab');
			assert.equal(snapshot.practicalActivityEvidence[0].criteria.length, 1);
		} else {
			assert.match(data, /Local lab completion/);
			assert.match(data, /https:\/\/container-atlas.amplify.app\/docker\/local-container-health-lab\//);
		}
	}
});

await journey('F: contributor finds the public review process, issue form and attribution', async (page) => {
	await visit(page, '/');
	const browse = page.locator('.atlas-global-menu summary');
	await browse.focus();
	await page.keyboard.press('Enter');
	const nav = page.getByRole('navigation', { name: 'Main navigation' });
	await nav.getByRole('link', { name: 'Contribute' }).click();
	await main(page).getByRole('heading', { name: 'Contribute to Container Atlas' }).waitFor();
	assert.match(await main(page).getByRole('link', { name: 'Propose an incident' }).getAttribute('href') ?? '', /template=incident-submission.yml/);
	assert.match(await main(page).getByRole('link', { name: /content templates/ }).getAttribute('href') ?? '', /CONTRIBUTING.md/);
	await main(page).getByRole('link', { name: 'contributors page' }).click();
	await main(page).getByRole('heading', { name: 'Contributors', exact: true, level: 1 }).waitFor();
}, { width: 390, height: 844 });

await journey('G: verification details expose declared environment, versions and linked run dates', async (page) => {
	await visit(page, '/docker/local-container-health-lab/');
	const disclosure = main(page).getByText('Verification and test details', { exact: false });
	await disclosure.click();
	const details = main(page).locator('.atlas-tested').first();
	assert.match(await details.innerText(), /Local environment/);
	assert.match(await details.innerText(), /Status metadata last reviewed/);
	assert.match(await details.innerText(), /Run record/);
	assert.match(await details.innerText(), /recorded \d{4}-\d{2}-\d{2}/);
});

await journey('H: homepage links each stage of its learning journey', async (page) => {
	await visit(page, '/');
	const journeyNav = main(page).getByRole('navigation', { name: 'Learning journey' });
	for (const path of ['/paths/#service-roadmaps', '/labs/', '/incidents/', '/forge/', '/roadmap/']) {
		assert.equal(await journeyNav.locator('a[href="' + path + '"]').count(), 1, 'learning journey link ' + path);
	}
});

for (const scenario of scenarios) {
	await journey(`Forge: ${scenario.id} verifies recovery and saves a simulation result`, async (page) => {
		await simulation(page, scenario);
		await visit(page, '/forge/');
		assert.match(await page.locator(`.scenario-card:has([data-start="${scenario.id}"])`).innerText(), /Completed/);
	}, { width: 768, height: 900 });
}

await journey('Search: published competency and Forge results support type filters and keyboard entry', async (page) => {
	await visit(page, '/');
	await page.keyboard.press('Control+k');
	const dialog = page.getByRole('dialog', { name: 'Search' });
	const query = dialog.locator('input[type="text"], input[type="search"]').first();
	await query.fill('memory ceiling');
	const forge = dialog.locator('a[href="/forge/scenarios/resource-exhaustion/"]').first();
	await forge.waitFor();
	assert.match(await forge.innerText(), /Forge.*memory ceiling/i);
	const filter = dialog.locator('summary').filter({ hasText: /^Type$/ });
	await filter.waitFor();
	if ((await filter.locator('..').getAttribute('open')) === null) await filter.click();
	await dialog.getByRole('checkbox', { name: /^Forge \(\d+\)$/ }).check();
	await forge.waitFor();
	await Promise.all([
		page.waitForURL('**/forge/scenarios/resource-exhaustion/'),
		forge.press('Enter'),
	]);
	await page.getByRole('button', { name: 'Search', exact: true }).click();
	await query.fill('ECS health checks');
	await dialog.locator('a[href*="/competencies/ecs.diagnose.health-checks/"]').first().waitFor();
	await page.keyboard.press('Escape');
	assert.ok(await dialog.isHidden());
});

await journey('Responsive navigation: phone, tablet and desktop pages have no horizontal body overflow', async (page) => {
	for (const width of [320, 768, 1366]) {
		await page.setViewportSize({ width, height: 900 });
		for (const path of ['/', '/ecs/', '/coverage/', '/assessments/', '/portfolio/', '/forge/', '/forge/?scenario=ecs-health-check']) {
			await visit(page, path);
			await main(page).getByRole('heading', { level: 1 }).waitFor();
			const { body, viewport } = await page.evaluate(() => ({ body: document.documentElement.scrollWidth, viewport: innerWidth }));
			assert.ok(body <= viewport + 1, `${path} at ${width}px overflows to ${body}px`);
		}
	}
});

await journey('Blocked storage and a missing route leave usable learning navigation', async (page) => {
	await page.addInitScript(() => {
		Storage.prototype.setItem = () => { throw new DOMException('Storage blocked', 'SecurityError'); };
	});
	await visit(page, '/competencies/foundations.container.explain/');
	await page.locator('#competency-progress').selectOption('practised');
	assert.match(await page.locator('#competency-status').innerText(), /could not save progress/);
	assert.equal(await page.locator('#competency-progress').inputValue(), 'not-started');
	const missing = await page.goto(origin + '/unknown-container-atlas-route/');
	assert.equal(missing?.status(), 404);
	await main(page).getByRole('heading', { level: 1 }).waitFor();
	assert.equal(await page.getByRole('link', { name: 'Container Atlas home' }).count(), 1);
});
