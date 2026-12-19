import { createHash } from 'node:crypto';

const REPOSITORY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.-]*\/[A-Za-z0-9][A-Za-z0-9_.-]*$/;
const SAFE_GIT_REF_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/;
const SAFE_SOURCE_PATH_PATTERN = /^[A-Za-z0-9._/-]+$/;

export function sha256(value) {
	return createHash('sha256').update(value).digest('hex');
}

export function validateSchemaSource(source) {
	const errors = [];
	if (!source || typeof source !== 'object' || Array.isArray(source)) return ['source must be a mapping'];
	if (typeof source.repository !== 'string' || !REPOSITORY_PATTERN.test(source.repository)) {
		errors.push('source.repository must use owner/repository form');
	}
	if (typeof source.path !== 'string' || !SAFE_SOURCE_PATH_PATTERN.test(source.path) || source.path.includes('..') || source.path.startsWith('/')) {
		errors.push('source.path must be a safe repository-relative path');
	}
	if (typeof source.ref !== 'string' || !SAFE_GIT_REF_PATTERN.test(source.ref) || source.ref.includes('..')) {
		errors.push('source.ref must be a safe Git ref');
	}
	if (typeof source.commit !== 'string' || !/^[a-f0-9]{40}$/.test(source.commit)) {
		errors.push('source.commit must be a full 40-character Git commit SHA');
	}
	if (typeof source.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(source.sha256)) {
		errors.push('source.sha256 must be a 64-character lowercase SHA-256 digest');
	}
	return errors;
}

export function compareUpstreamSchema(record, upstream) {
	if (upstream.notFound) {
		return { status: 'review', detail: `source file no longer exists at ${record.source.repository}/${record.source.path}` };
	}
	if (upstream.sha256 !== record.source.sha256) {
		return { status: 'review', detail: `upstream content differs from the pinned ${record.source.commit} copy` };
	}
	return { status: 'current', detail: 'upstream file matches the pinned content' };
}

export async function fetchUpstreamSchema(source, {
	fetchImpl = fetch,
	sleepImpl = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
	token = process.env.GITHUB_TOKEN,
} = {}) {
	const path = source.path.split('/').map(encodeURIComponent).join('/');
	const url = `https://api.github.com/repos/${source.repository}/contents/${path}?ref=${encodeURIComponent(source.ref)}`;
	const headers = {
		accept: 'application/vnd.github+json',
		'user-agent': 'container-atlas-schema-freshness',
		'x-github-api-version': '2022-11-28',
	};
	if (typeof token === 'string' && token.trim()) headers.authorization = `Bearer ${token.trim()}`;

	for (let attempt = 1; attempt <= 3; attempt++) {
		let response;
		try {
			response = await fetchImpl(url, { headers, signal: AbortSignal.timeout(15_000) });
		} catch (error) {
			if (attempt === 3) throw error;
			await sleepImpl(1000 * attempt);
			continue;
		}
		if (response.status === 404) return { notFound: true, url };
		if (!response.ok) {
			if (attempt < 3 && (response.status === 429 || response.status >= 500)) {
				await sleepImpl(1000 * attempt);
				continue;
			}
			throw new Error(`GitHub API returned HTTP ${response.status}`);
		}
		const result = await response.json();
		if (result?.type !== 'file' || result?.encoding !== 'base64' || typeof result?.content !== 'string') {
			throw new Error('GitHub content response did not include a base64 file');
		}
		return { notFound: false, sha256: sha256(Buffer.from(result.content.replace(/\s/g, ''), 'base64')), url };
	}
	throw new Error(`Could not fetch ${url}`);
}
