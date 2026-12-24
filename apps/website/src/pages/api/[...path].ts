import type { APIRoute } from 'astro';

export const prerender = false;

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), {
	status,
	headers: {
		'content-type': 'application/json; charset=utf-8',
		'cache-control': 'no-store, private',
		'x-content-type-options': 'nosniff',
	},
});

// Auth and per-user progress are handled directly by Amplify Auth (GitHub-only) and
// Postgres Row Level Security. This route exposes only the public backend endpoint
// and publishable key injected by Amplify at runtime.
export const ALL: APIRoute = async ({ request }) => {
	const { pathname } = new URL(request.url);
	const url = process.env.AMPLIFY_BACKEND_URL;
	const publishableKey = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;
	const available = Boolean(url && publishableKey);

	if (pathname === '/api/auth/status' && request.method === 'GET') {
		return json({ available });
	}
	if (pathname === '/api/auth/config' && request.method === 'GET') {
		if (!available) return json({ available: false });
		return json({ available: true, url, publishableKey });
	}
	return json({ error: 'Not found.' }, 404);
};
