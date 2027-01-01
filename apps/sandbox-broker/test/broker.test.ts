import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ipPermission, loginUrl, parseAssumeRole, parseBudget } from '../src/aws.ts';
import { hmacHex, readCookie, sameHex, sign, verify } from '../src/cookie.ts';
import { consoleDestination, esc, page } from '../src/html.ts';
import { credentialSeconds, eligibility, ipRule, isSameOriginPost, roleSessionName, type EligibilityInput } from '../src/rules.ts';
import { handler } from '../src/lambda.ts';
import { countsTowardDailyCap, sessionsToday } from '../src/aws-native.ts';

const NOW = Date.parse('2026-11-21T12:00:00Z');
const MIN = 60_000;
const base: EligibilityInput = {
	now: NOW,
	githubCreatedAt: '2020-01-01T00:00:00Z',
	recent: [],
	login: 'Octo-Cat',
	testers: [],
	sessionsToday: 0,
	dailyCap: 30,
	budget: { actual: 3, limit: 20 },
};

test('direct GET /start links redirect to the broker entry page', async () => {
	const response = await handler({
		version: '2.0', routeKey: '$default', rawPath: '/start', rawQueryString: '',
		headers: { host: 's57ba0y18k.execute-api.eu-west-2.amazonaws.com' },
		requestContext: { http: { method: 'GET', sourceIp: '203.0.113.1' } }, isBase64Encoded: false,
	} as never);
	assert.equal(response.statusCode, 303);
	assert.equal(response.headers?.location, '/');
});

test('null-origin same-origin form navigations pass the broker guard', async (t) => {
	const previousSecret = process.env.SESSION_SECRET;
	process.env.SESSION_SECRET = 'test-only-session-secret';
	t.after(() => {
		if (previousSecret === undefined) delete process.env.SESSION_SECRET;
		else process.env.SESSION_SECRET = previousSecret;
	});
	const response = await handler({
		version: '2.0', routeKey: '$default', rawPath: '/start', rawQueryString: '',
		headers: { host: 's57ba0y18k.execute-api.eu-west-2.amazonaws.com', origin: 'null', 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' },
		requestContext: { http: { method: 'POST', sourceIp: '203.0.113.1' } }, isBase64Encoded: false,
	} as never);
	assert.equal(response.statusCode, 303);
	assert.equal(response.headers?.location, '/');
});

test('cross-site null-origin form submissions are rejected', async () => {
	const response = await handler({
		version: '2.0', routeKey: '$default', rawPath: '/start', rawQueryString: '',
		headers: { host: 's57ba0y18k.execute-api.eu-west-2.amazonaws.com', origin: 'null', 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' },
		requestContext: { http: { method: 'POST', sourceIp: '203.0.113.1' } }, isBase64Encoded: false,
	} as never);
	assert.equal(response.statusCode, 403);
});

test('isSameOriginPost allows exact origin or same-origin null navigation only', () => {
	assert.equal(isSameOriginPost(new Headers({ origin: 'https://broker.example' }), 'https://broker.example'), true);
	assert.equal(isSameOriginPost(new Headers({
		origin: 'null', 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document',
	}), 'https://broker.example'), true);
	assert.equal(isSameOriginPost(new Headers({ origin: 'https://evil.example' }), 'https://broker.example'), false);
	assert.equal(isSameOriginPost(new Headers({
		origin: 'null', 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document',
	}), 'https://broker.example'), false);
});

test('failed provisioning does not count toward the daily session cap', () => {
	assert.equal(countsTowardDailyCap(undefined), true);
	assert.equal(countsTowardDailyCap('ended'), true);
	assert.equal(countsTowardDailyCap('error'), false);
	assert.equal(countsTowardDailyCap('provision-failed'), false);
});

test('sessionsToday paginates the day index and retries UnprocessedKeys', async () => {
	const table = 'atlas-sandbox-leases';
	let queryCalls = 0;
	let batchCalls = 0;
	const fakeClient = {
		async send(command: { constructor: { name: string }; input: Record<string, unknown> }) {
			if (command.constructor.name === 'QueryCommand') {
				queryCalls++;
				if (queryCalls === 1) {
					return {
						Items: [{ pk: 'LEASE#active', sk: 'META' }, { pk: 'LEASE#failed', sk: 'META' }],
						LastEvaluatedKey: { pk: 'LEASE#failed', sk: 'META' },
					};
				}
				return { Items: [{ pk: 'LEASE#active', sk: 'META' }, { pk: 'LEASE#ended', sk: 'META' }] };
			}
			if (command.constructor.name === 'BatchGetCommand') {
				batchCalls++;
				const req = (command.input.RequestItems as Record<string, { Keys: Array<{ pk: string; sk: string }>; ProjectionExpression: string }>)[table];
				assert.equal(req.ProjectionExpression, 'pk, end_reason');
				const uniqueKeys = new Set(req.Keys.map((key) => `${key.pk}\0${key.sk}`));
				assert.equal(uniqueKeys.size, req.Keys.length, 'BatchGetCommand must not receive duplicate keys');
				if (batchCalls === 1) {
					assert.equal(req.Keys.length, 3);
					return {
						Responses: { [table]: [{ pk: 'LEASE#active' }, { pk: 'LEASE#failed', end_reason: 'provision-failed' }] },
						UnprocessedKeys: { [table]: { Keys: [{ pk: 'LEASE#ended', sk: 'META' }] } },
					};
				}
				return { Responses: { [table]: [{ pk: 'LEASE#ended', end_reason: 'ended' }] } };
			}
			throw new Error(`unexpected command ${command.constructor.name}`);
		},
	};
	const total = await sessionsToday(NOW, fakeClient as never);
	assert.equal(total, 2);
	assert.equal(queryCalls, 2);
	assert.equal(batchCalls, 2);
});

test('broker HTML supports system light mode, explicit light theme, and avoids external font requests', async () => {
	const response = page('Sandbox', '<p>hi</p>', 'https://container-atlas.amplify.app');
	const html = await response.text();
	assert.match(html, /@media \(prefers-color-scheme: light\)/);
	assert.match(html, /:root\[data-theme='light'\]/);
	assert.doesNotMatch(html, /fonts\.googleapis\.com|fonts\.gstatic\.com/);
	assert.equal(
		response.headers.get('content-security-policy'),
		"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'self'; base-uri 'none'",
	);
});

test('an established GitHub user with nothing running may start', () => {
	assert.deepEqual(eligibility(base), { ok: true });
});

test('GitHub accounts under 90 days old are refused', () => {
	const r = eligibility({ ...base, githubCreatedAt: new Date(NOW - 89 * 24 * 60 * MIN).toISOString() });
	assert.equal(r.ok, false);
	assert.match((r as { reason: string }).reason, /90 days/);
	assert.equal(eligibility({ ...base, githubCreatedAt: 'not a date' }).ok, false);
});

test('one session at a time', () => {
	const r = eligibility({ ...base, recent: [{ started_at: NOW - 5 * MIN, ended_at: null }] });
	assert.match((r as { reason: string }).reason, /already have a session/);
});

test('three sessions a day', () => {
	const recent = [3, 2, 1].map((h) => ({ started_at: NOW - h * 60 * MIN, ended_at: NOW - h * 60 * MIN + 30 * MIN }));
	const r = eligibility({ ...base, recent });
	assert.match((r as { reason: string }).reason, /used your 3 sessions/);
	assert.match((r as { reason: string }).reason, /in about 21 hours/);
});

test('beta: five sessions every 30 days', () => {
	const DAY = 24 * 60 * MIN;
	const recent = [20, 15, 10, 5, 2].map((d) => ({ started_at: NOW - d * DAY, ended_at: NOW - d * DAY + 30 * MIN }));
	const r = eligibility({ ...base, recent });
	assert.match((r as { reason: string }).reason, /5 sessions every 30 days/);
	assert.match((r as { reason: string }).reason, /in about 10 days/);
	assert.equal(eligibility({ ...base, recent: recent.slice(1) }).ok, true);
});

test('beta: a closed tester list, matched case-insensitively', () => {
	assert.equal(eligibility({ ...base, testers: ['octo-cat'] }).ok, true);
	assert.match((eligibility({ ...base, testers: ['someone-else'] }) as { reason: string }).reason, /closed beta/);
});

test('ten minutes between sessions', () => {
	const r = eligibility({ ...base, recent: [{ started_at: NOW - 64 * MIN, ended_at: NOW - 4 * MIN }] });
	assert.match((r as { reason: string }).reason, /in 6 minutes/);
	assert.equal(eligibility({ ...base, recent: [{ started_at: NOW - 70 * MIN, ended_at: NOW - 10 * MIN }] }).ok, true);
});

test('the site-wide daily cap', () => {
	assert.match((eligibility({ ...base, sessionsToday: 30 }) as { reason: string }).reason, /limit of sessions for today/);
});

test('the budget: refuse at 90%, and when it cannot be read', () => {
	assert.equal(eligibility({ ...base, budget: { actual: 17.99, limit: 20 } }).ok, true);
	assert.match((eligibility({ ...base, budget: { actual: 18, limit: 20 } }) as { reason: string }).reason, /budget/);
	assert.match((eligibility({ ...base, budget: null }) as { reason: string }).reason, /couldn't check its budget/);
});

test('credentials never outlast the session, within STS limits', () => {
	assert.equal(credentialSeconds(NOW, NOW + 60 * MIN), 3600);
	assert.equal(credentialSeconds(NOW, NOW + 30 * MIN), 1800);
	assert.equal(credentialSeconds(NOW, NOW + 2 * MIN), 900); // STS minimum; cleanup revokes at the end
	assert.equal(credentialSeconds(NOW, NOW + 999 * MIN), 3600);
});

test('role session names are valid STS names', () => {
	assert.equal(roleSessionName('octo-cat'), 'gh-octo-cat');
	assert.match(roleSessionName('a b/c'.repeat(30)), /^[\w+=,.@-]{1,64}$/);
});

test('security group rules come only from real IP addresses', () => {
	assert.deepEqual(ipRule('203.0.113.7'), { cidr: '203.0.113.7/32', v6: false });
	assert.deepEqual(ipRule('2001:db8::1'), { cidr: '2001:db8::1/128', v6: true });
	assert.equal(ipRule('999.1.1.1'), null);
	assert.equal(ipRule('0.0.0.0/0'), null);
	assert.equal(ipRule(''), null);
});

test('EC2 rule parameters allow port 80 from one address', () => {
	assert.deepEqual(ipPermission('203.0.113.7/32', false), {
		'IpPermissions.1.IpProtocol': 'tcp',
		'IpPermissions.1.FromPort': '80',
		'IpPermissions.1.ToPort': '80',
		'IpPermissions.1.IpRanges.1.CidrIp': '203.0.113.7/32',
		'IpPermissions.1.IpRanges.1.Description': 'Sandbox learner',
	});
	assert.equal(ipPermission('2001:db8::1/128', true)['IpPermissions.1.Ipv6Ranges.1.CidrIpv6'], '2001:db8::1/128');
});

test('AssumeRole responses are parsed', () => {
	const body = `<AssumeRoleResponse><AssumeRoleResult><Credentials>
		<AccessKeyId>ASIAEXAMPLE</AccessKeyId><SecretAccessKey>secret</SecretAccessKey>
		<SessionToken>token</SessionToken><Expiration>2026-11-21T13:00:00Z</Expiration>
	</Credentials></AssumeRoleResult></AssumeRoleResponse>`;
	assert.deepEqual(parseAssumeRole(body), { accessKeyId: 'ASIAEXAMPLE', secretAccessKey: 'secret', sessionToken: 'token', expiration: '2026-11-21T13:00:00Z' });
	assert.throws(() => parseAssumeRole('<Error/>'));
});

test('budget responses are parsed', () => {
	assert.deepEqual(parseBudget({ Budget: { BudgetLimit: { Amount: '20.0' }, CalculatedSpend: { ActualSpend: { Amount: '4.12' } } } }), { actual: 4.12, limit: 20 });
	assert.deepEqual(parseBudget({ Budget: { BudgetLimit: { Amount: '20' } } }), { actual: 0, limit: 20 });
	assert.throws(() => parseBudget({}));
});

test('the console link carries the token, issuer and destination', () => {
	const u = new URL(loginUrl('tok', 'https://eu-west-2.console.aws.amazon.com/cloudshell/home?region=eu-west-2', 'https://broker.example'));
	assert.equal(u.origin, 'https://signin.aws.amazon.com');
	assert.equal(u.searchParams.get('Action'), 'login');
	assert.equal(u.searchParams.get('SigninToken'), 'tok');
	assert.equal(u.searchParams.get('Destination'), 'https://eu-west-2.console.aws.amazon.com/cloudshell/home?region=eu-west-2');
});

test('console destinations include ECR repositories', () => {
	assert.equal(consoleDestination('ecr', 'eu-west-2'), 'https://eu-west-2.console.aws.amazon.com/ecr/repositories?region=eu-west-2');
	assert.equal(consoleDestination('unknown', 'eu-west-2'), 'https://eu-west-2.console.aws.amazon.com/cloudshell/home?region=eu-west-2');
});

test('signed cookies round-trip, and reject tampering and expiry', async () => {
	const token = await sign({ id: 1, login: 'octo' }, 's3cret', 60, NOW);
	assert.deepEqual(await verify(token, 's3cret', NOW + 1000), { id: 1, login: 'octo', exp: NOW + 60_000 });
	assert.equal(await verify(token, 'other', NOW), null);
	assert.equal(await verify(token, 's3cret', NOW + 61_000), null);
	const [body, sig] = token.split('.');
	const forged = Buffer.from(JSON.stringify({ id: 2, login: 'evil', exp: NOW + 60_000 })).toString('base64url');
	assert.equal(await verify(`${forged}.${sig}`, 's3cret', NOW), null);
	assert.equal(await verify(`${body}`, 's3cret', NOW), null);
	assert.equal(await verify(undefined, 's3cret', NOW), null);
});

test('callback signatures match what the cleanup function sends', async () => {
	// Python: hmac.new(b"x"*32, b'{"a":1}', hashlib.sha256).hexdigest()
	const sig = await hmacHex('x'.repeat(32), '{"a":1}');
	const { createHmac } = await import('node:crypto');
	assert.equal(sig, createHmac('sha256', 'x'.repeat(32)).update('{"a":1}').digest('hex'));
	assert.equal(sameHex(sig, sig), true);
	assert.equal(sameHex(sig, sig.replace(/.$/, (c) => (c === '0' ? '1' : '0'))), false);
	assert.equal(sameHex(sig, ''), false);
});

test('cookies and HTML escaping', () => {
	assert.equal(readCookie('a=1; atlas_session=x.y; b=2', 'atlas_session'), 'x.y');
	assert.equal(readCookie(null, 'atlas_session'), undefined);
	assert.equal(esc('<script>"x"&\'y\''), '&lt;script&gt;&quot;x&quot;&amp;&#39;y&#39;');
});
