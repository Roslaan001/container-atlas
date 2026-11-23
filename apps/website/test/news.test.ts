// Unit tests for AWS news and blog parser logic.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { cleanEntityText, filterAnnouncements, parseBlogXml } from '../src/news-parser.ts';

describe('Entity text cleaner', () => {
	test('strips CDATA wrappers', () => {
		assert.equal(cleanEntityText('<![CDATA[Amazon ECS adds feature]]>'), 'Amazon ECS adds feature');
	});

	test('decodes common HTML entities and apostrophes', () => {
		assert.equal(cleanEntityText('Amazon EKS &amp; Fargate &#8217;new&#8217; &quot;features&quot; &lt;v2&gt;'), 'Amazon EKS & Fargate ’new’ "features" <v2>');
		assert.equal(cleanEntityText('It&#039;s ready'), 'It’s ready');
	});

	test('trims whitespace', () => {
		assert.equal(cleanEntityText('  hello world   '), 'hello world');
	});
});

describe('Blog XML parser', () => {
	const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
	<channel>
		<title>AWS Containers Blog</title>
		<item>
			<title><![CDATA[Running EKS Auto Mode in Production]]></title>
			<link>https://aws.amazon.com/blogs/containers/running-eks-auto-mode-in-production/</link>
			<pubDate>Wed, 20 Nov 2026 14:00:00 +0000</pubDate>
		</item>
		<item>
			<title>Building Lean Lambda Containers</title>
			<link>https://aws.amazon.com/blogs/containers/building-lean-lambda-containers/</link>
			<pubDate>Tue, 19 Nov 2026 10:00:00 +0000</pubDate>
		</item>
		<item>
			<title>External Phishing Link</title>
			<link>https://malicious.example.com/exploit</link>
			<pubDate>Mon, 18 Nov 2026 08:00:00 +0000</pubDate>
		</item>
	</channel>
</rss>`;

	test('parses items and filters to valid AWS blog URLs only', () => {
		const items = parseBlogXml(sampleXml);
		assert.equal(items.length, 2);
		assert.equal(items[0].title, 'Running EKS Auto Mode in Production');
		assert.equal(items[0].url, 'https://aws.amazon.com/blogs/containers/running-eks-auto-mode-in-production/');
		assert.ok(items[0].date instanceof Date);
		assert.equal(items[1].title, 'Building Lean Lambda Containers');
	});

	test('handles empty or malformed XML safely without throwing', () => {
		assert.deepEqual(parseBlogXml(''), []);
		assert.deepEqual(parseBlogXml('not xml at all'), []);
		assert.deepEqual(parseBlogXml('<rss><channel></channel></rss>'), []);
	});
});

describe('Announcements filter', () => {
	const now = Date.now();
	const dayMs = 86_400_000;

	test('deduplicates announcements across multiple tags and combines services', () => {
		const items = filterAnnouncements([
			{
				tag: 'amazon-ecs',
				label: 'ECS',
				items: [
					{
						id: 'ann-1',
						additionalFields: {
							headline: 'AWS announces Graviton4 support for ECS',
							headlineUrl: '/about-aws/whats-new/2026/11/ecs-graviton4/',
							postDateTime: new Date(now - 2 * dayMs).toISOString(),
						},
					},
				],
			},
			{
				tag: 'aws-fargate',
				label: 'Fargate',
				items: [
					{
						id: 'ann-1', // Same ID, announced for both ECS and Fargate
						additionalFields: {
							headline: 'AWS announces Graviton4 support for ECS',
							headlineUrl: '/about-aws/whats-new/2026/11/ecs-graviton4/',
							postDateTime: new Date(now - 2 * dayMs).toISOString(),
						},
					},
				],
			},
		]);

		assert.equal(items.length, 1);
		assert.equal(items[0].title, 'AWS announces Graviton4 support for ECS');
		assert.deepEqual(items[0].services, ['ECS', 'Fargate']);
		assert.equal(items[0].url, 'https://aws.amazon.com/about-aws/whats-new/2026/11/ecs-graviton4/');
	});

	test('filters out items older than requested window (e.g. 90 days)', () => {
		const items = filterAnnouncements(
			[
				{
					tag: 'amazon-eks',
					label: 'EKS',
					items: [
						{
							id: 'recent',
							additionalFields: {
								headline: 'Recent announcement',
								headlineUrl: '/recent',
								postDateTime: new Date(now - 10 * dayMs).toISOString(),
							},
						},
						{
							id: 'ancient',
							additionalFields: {
								headline: 'Ancient announcement',
								headlineUrl: '/ancient',
								postDateTime: new Date(now - 120 * dayMs).toISOString(),
							},
						},
					],
				},
			],
			90,
		);

		assert.equal(items.length, 1);
		assert.equal(items[0].title, 'Recent announcement');
	});
});
