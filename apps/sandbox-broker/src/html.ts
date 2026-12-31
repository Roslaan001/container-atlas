// Server-rendered pages. Plain HTML and a few lines of script, so the page works on any phone.

export const esc = (s: unknown) =>
	String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function consoleDestination(service: string, region: string): string {
	const destinations: Record<string, string> = {
		cloudshell: `https://${region}.console.aws.amazon.com/cloudshell/home?region=${region}`,
		ecs: `https://${region}.console.aws.amazon.com/ecs/v2/clusters?region=${region}`,
		ecr: `https://${region}.console.aws.amazon.com/ecr/repositories?region=${region}`,
		lambda: `https://${region}.console.aws.amazon.com/lambda/home?region=${region}#/functions`,
	};
	return destinations[service] ?? destinations.cloudshell;
}

export function page(title: string, body: string, siteUrl: string): Response {
	const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Space+Grotesk:wght@500;600;700&display=swap" rel="stylesheet">
<title>${esc(title)} · Container Atlas sandbox</title>
<style>
:root { color-scheme: dark; --fg: #e7edf2; --muted: #8b9aa8; --bg: #0b1118; --surface: #101923; --line: #263441; --accent: #65d59a; --warn: #f1bd6b; --warn-bg: #382c22; }
@media (prefers-color-scheme: light) { :root:not([data-theme='dark']) { color-scheme: light; --fg: #1f2b34; --muted: #53636f; --bg: #f3f6f8; --surface: #fff; --line: #d6e0e6; --accent: #187647; --warn: #855900; --warn-bg: #fff1d8; } }
:root[data-theme='light'] { color-scheme: light; --fg: #1f2b34; --muted: #53636f; --bg: #f3f6f8; --surface: #fff; --line: #d6e0e6; --accent: #187647; --warn: #855900; --warn-bg: #fff1d8; }
* { box-sizing: border-box; }
body { margin: 0; font: 16px/1.55 'DM Sans', Inter, system-ui, sans-serif; color: var(--fg); background: var(--bg); }
main { max-width: 44rem; margin: 0 auto; padding: 1.5rem 1rem 3rem; }
header { border-bottom: 1px solid var(--line); padding: 0.75rem max(1rem, calc((100% - 42rem) / 2)); background: var(--surface); }
header a { color: var(--fg); font: 600 1.05rem/1.2 'Space Grotesk', 'DM Sans', sans-serif; text-decoration: none; letter-spacing: -0.03em; }
h1, h2 { font-family: 'Space Grotesk', 'DM Sans', sans-serif; }
h1 { font-size: clamp(1.9rem, 5vw, 2.5rem); line-height: 1.05; letter-spacing: -0.045em; margin: 0.5rem 0 1rem; }
h2 { font-size: 1.15rem; margin: 1.75rem 0 0.5rem; }
a { color: var(--accent); }
.muted { color: var(--muted); font-size: 0.9rem; }
.beta { display: inline-block; margin-left: 0.25rem; padding: 0 0.5rem; border: 1px solid var(--warn); border-radius: 999px; color: var(--warn); font-size: 0.8rem; font-weight: 600; }
.box { border: 1px solid var(--line); border-radius: 3px; background: var(--surface); padding: 1rem; margin: 1rem 0; }
.warn { border-color: var(--warn); background: var(--warn-bg); color: var(--warn); }
.timer { font-size: 2.25rem; font-weight: 700; font-variant-numeric: tabular-nums; }
.actions { display: grid; grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr)); gap: 0.6rem; }
.btn, button { display: flex; align-items: center; justify-content: center; min-height: 2.75rem; padding: 0.5rem 1rem; border-radius: 0.5rem;
  border: 1px solid var(--accent); background: var(--accent); color: var(--bg); font: inherit; font-weight: 600; text-decoration: none; cursor: pointer; width: 100%; }
.btn.secondary, button.secondary { background: transparent; color: var(--accent); }
form { margin: 0; }
pre { overflow-x: auto; padding: 0.75rem; border: 1px solid var(--line); border-radius: 0.5rem; font-size: 0.85rem; }
ul { padding-left: 1.25rem; }
</style>
</head>
<body>
<header><a href="${esc(siteUrl)}/">Container Atlas</a> <span class="muted">sandbox</span> <span class="beta">Beta</span></header>
<main>
<p class="box muted"><strong>The sandbox is in beta.</strong> Limits may change, and it closes for the rest of the month if its budget runs out.
Found a problem? <a href="https://github.com/Roslaan001/container-atlas/issues/new?template=problem-with-page.yml&amp;title=Sandbox%3A%20">Report it</a>.</p>
${body}</main>
</body>
</html>`;
	return new Response(html, {
		headers: {
			'content-type': 'text/html; charset=utf-8',
			'cache-control': 'no-store',
			'x-frame-options': 'DENY',
			'referrer-policy': 'no-referrer',
			'content-security-policy': "default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'unsafe-inline'; form-action 'self'; base-uri 'none'",
		},
	});
}

export const RULES = `
<ul>
	<li><strong>60 minutes</strong> per session, no extensions. Everything is deleted when it ends.</li>
	<li>Up to <strong>3 sessions a day and 5 every 30 days</strong> during the beta, one at a time.</li>
	<li>The beta is capped at <strong>2 sessions per day across all learners</strong>.</li>
	<li>Only <strong>ECS, ECR, Lambda, CloudWatch, load balancers, CloudShell and ECS Exec</strong>, in Europe (London), eu-west-2.</li>
	<li>Nothing you build is reachable from the internet, except a public load balancer that answers only your IP address.</li>
	<li>ECS tasks are limited to 1 vCPU and 4 GB, four across the account. Only the approved VPC-bound Lambda function can run; it is limited to 1,024 MB, 60 seconds and one concurrent invocation.</li>
</ul>`;

export function countdown(expiresAt: number): string {
	return `<div class="box" id="timer-box"><div class="muted">Time left</div><div class="timer" id="timer">--:--</div><div id="timer-note" class="muted"></div></div>
<script>
(() => {
	const end = ${Number(expiresAt)};
	const t = document.getElementById('timer'), note = document.getElementById('timer-note'), box = document.getElementById('timer-box');
	const tick = () => {
		const left = Math.max(0, end - Date.now());
		const m = Math.floor(left / 60000), s = Math.floor((left % 60000) / 1000);
		t.textContent = m + ':' + String(s).padStart(2, '0');
		if (left === 0) { note.textContent = 'Session over. The account is being cleaned.'; setTimeout(() => location.reload(), 3000); return; }
		if (left <= 5 * 60000) { box.className = 'box warn'; note.textContent = 'Less than 5 minutes left. Everything will be deleted.'; }
		else if (left <= 10 * 60000) { box.className = 'box warn'; note.textContent = 'Less than 10 minutes left.'; }
		setTimeout(tick, 1000);
	};
	tick();
})();
</script>`;
}
