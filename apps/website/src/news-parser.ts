// News parser: Pure parsing and filtering logic for AWS What's New and AWS Containers Blog.
// Used by apps/website/src/pages/news.astro and tested by apps/website/test/news.test.ts.

export interface NewsItem {
	title: string;
	url: string;
	date: Date;
	services: string[];
}

export interface RawDirectoryItem {
	id: string;
	additionalFields?: {
		headline?: string;
		headlineUrl?: string;
		postDateTime?: string;
	};
}

export function cleanEntityText(s = ''): string {
	return s
		.replace(/^<!\[CDATA\[|\]\]>$/g, '')
		.replace(/&amp;/g, '&')
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&quot;/g, '"')
		.replace(/&#0?39;|&#8217;/g, '’')
		.trim();
}

export function parseBlogXml(xml: string, baseUrl = 'https://aws.amazon.com'): NewsItem[] {
	if (!xml) return [];
	const tag = (block: string, name: string) => cleanEntityText(block.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`))?.[1]);
	return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)]
		.map(([, b]) => ({
			title: tag(b, 'title'),
			url: tag(b, 'link'),
			date: new Date(tag(b, 'pubDate')),
			services: [] as string[],
		}))
		.filter((i) => i.title && i.url.startsWith(`${baseUrl}/blogs/`) && !Number.isNaN(i.date.getTime()))
		.slice(0, 10);
}

export function filterAnnouncements(
	itemsByTag: { tag: string; label: string; items: RawDirectoryItem[] }[],
	days = 90,
	limit = 60,
	baseUrl = 'https://aws.amazon.com',
): NewsItem[] {
	const byId = new Map<string, NewsItem>();
	const since = Date.now() - days * 86_400_000;
	for (const { label, items } of itemsByTag) {
		for (const item of items ?? []) {
			const f = item.additionalFields ?? {};
			const date = new Date(f.postDateTime ?? '');
			if (!f.headline || !f.headlineUrl || Number.isNaN(date.getTime()) || date.getTime() < since) continue;
			let parsedUrl: URL;
			try {
				parsedUrl = new URL(f.headlineUrl, baseUrl);
			} catch {
				continue;
			}
			if (parsedUrl.origin !== new URL(baseUrl).origin) continue;
			const existing = byId.get(item.id);
			if (existing) {
				if (!existing.services.includes(label)) existing.services.push(label);
			} else {
				byId.set(item.id, {
					title: cleanEntityText(f.headline),
					url: parsedUrl.href,
					date,
					services: [label],
				});
			}
		}
	}
	return [...byId.values()].sort((a, b) => b.date.getTime() - a.date.getTime()).slice(0, limit);
}
