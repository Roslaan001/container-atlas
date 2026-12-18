export const VERSION_PATTERN = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export function parseReleaseVersion(value) {
	if (typeof value !== 'string') return null;
	const match = VERSION_PATTERN.exec(value.trim());
	return match ? match.slice(1).map(Number) : null;
}

export function compareReleaseVersions(left, right) {
	const a = parseReleaseVersion(left);
	const b = parseReleaseVersion(right);
	if (!a || !b) throw new TypeError(`Expected stable x.y.z versions, got "${left}" and "${right}"`);
	for (let i = 0; i < a.length; i++) {
		if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
	}
	return 0;
}

export function validateVersionWatch(watch) {
	const errors = [];
	if (!watch || typeof watch !== 'object' || Array.isArray(watch)) return ['entry must be a mapping'];
	if (typeof watch.page !== 'string' || !/^docs\/[A-Za-z0-9._/-]+\.mdx?$/.test(watch.page) || watch.page.includes('..')) {
		errors.push('page must be a Markdown path under docs/ without parent-directory segments');
	}
	if (typeof watch.product !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9 _.+/-]{0,79}$/.test(watch.product)) {
		errors.push('product must be a short plain-text name');
	}
	if (typeof watch.repository !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.-]*\/[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(watch.repository)) {
		errors.push('repository must use owner/repository form');
	}
	if (!parseReleaseVersion(watch.tested_version)) errors.push('tested_version must be a stable x.y.z version (optional v prefix)');
	if (watch.tag_prefix !== undefined && (typeof watch.tag_prefix !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/.test(watch.tag_prefix))) {
		errors.push('tag_prefix must be a short literal prefix used before a stable x.y.z release tag');
	}
	return errors;
}

export async function fetchLatestRelease(
	repository,
{
	fetchImpl = fetch,
	sleepImpl = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
	token = process.env.GITHUB_TOKEN,
	tagPrefix = '',
} = {},
) {
	const url = `https://api.github.com/repos/${repository}/releases/latest`;
	const headers = {
		accept: 'application/vnd.github+json',
		'user-agent': 'container-atlas-version-watch',
		'x-github-api-version': '2022-11-28',
	};
	if (typeof token === 'string' && token.trim() !== '') {
		headers.authorization = `Bearer ${token.trim()}`;
	}
	for (let attempt = 1; attempt <= 3; attempt++) {
		let response;
		try {
			response = await fetchImpl(url, {
				headers,
				signal: AbortSignal.timeout(15_000),
			});
		} catch (error) {
			if (attempt === 3) throw error;
			await sleepImpl(1000 * attempt);
			continue;
		}
		if (!response.ok) {
			if (attempt < 3 && (response.status === 429 || response.status >= 500)) {
				await sleepImpl(1000 * attempt);
				continue;
			}
			throw new Error(`GitHub API returned HTTP ${response.status}`);
		}
		const release = await response.json();
		if (typeof release?.tag_name !== 'string') throw new Error('GitHub release response has no tag_name');
		if (tagPrefix && !release.tag_name.startsWith(tagPrefix)) {
			throw new Error(`latest tag "${release.tag_name}" does not start with configured prefix "${tagPrefix}"`);
		}
		const version = tagPrefix ? release.tag_name.slice(tagPrefix.length) : release.tag_name;
		if (!parseReleaseVersion(version)) throw new Error(`latest tag "${release.tag_name}" is not a stable x.y.z version after removing its configured prefix`);
		return version;
	}
	throw new Error(`Could not fetch ${url}`);
}
