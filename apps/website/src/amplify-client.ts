import { createClient } from '@aws-amplifygen3/backend-client-js';

type AmplifyConfig = { available: boolean; url?: string; publishableKey?: string };
type AmplifyClient = ReturnType<typeof createClient>;

let configPromise: Promise<AmplifyConfig> | undefined;
let clientPromise: Promise<AmplifyClient | null> | undefined;

export function getAmplifyConfig(): Promise<AmplifyConfig> {
	configPromise ??= fetch('/api/auth/config', { cache: 'no-store', credentials: 'same-origin' })
		.then(async (response) => {
			if (!response.ok) return { available: false };
			const body = await response.json().catch(() => null) as AmplifyConfig | null;
			if (!body?.available || typeof body.url !== 'string' || typeof body.publishableKey !== 'string') {
				return { available: false };
			}
			return { available: true, url: body.url, publishableKey: body.publishableKey };
		})
		.catch(() => ({ available: false }));
	return configPromise;
}

export function getAmplifyClient(): Promise<AmplifyClient | null> {
	clientPromise ??= getAmplifyConfig().then((config) => {
		if (!config.available || !config.url || !config.publishableKey) return null;
		return createClient(config.url, config.publishableKey, {
			auth: { sessionStore: 'cookie' },
		});
	});
	return clientPromise;
}
