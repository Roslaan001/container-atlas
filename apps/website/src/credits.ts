// Who to credit for a page: its Git authors (matched to content/contributors.yaml) plus the
// reviewers and verifiers named in its frontmatter. Email addresses are read from Git only to
// recognise GitHub noreply addresses, and are never returned or rendered.
import { execFileSync } from 'node:child_process';
import { getCollection, type CollectionEntry } from 'astro:content';
import type { ContributorWork } from './contributor-work';

export interface Person {
	/** Stable key: the GitHub login when known, otherwise the Git author name. */
	key: string;
	name: string;
	login?: string;
	role?: string;
	notes: string[];
	contributions: ContributorWork[];
}

const BOT = /\[bot\]$|^(dependabot|github-actions|renovate)\b/i;
// <id>+<login>@users.noreply.github.com, or the older <login>@users.noreply.github.com.
const NOREPLY = /^(?:\d+\+)?([A-Za-z0-9-]+)@users\.noreply\.github\.com$/i;

let registry: Promise<CollectionEntry<'contributors'>[]> | undefined;
const contributors = () => (registry ??= getCollection('contributors'));

const shallow = (() => {
	try {
		return execFileSync('git', ['rev-parse', '--is-shallow-repository'], { encoding: 'utf8' }).trim() === 'true';
	} catch {
		return true;
	}
})();

const authorCache = new Map<string, { name: string; email: string }[]>();

/** Git authors of a file, earliest first, following renames. Empty in a shallow clone. */
function gitAuthors(filePath: string | undefined): { name: string; email: string }[] {
	if (!filePath || shallow) return [];
	const cached = authorCache.get(filePath);
	if (cached) return cached;
	let out = '';
	try {
		out = execFileSync('git', ['log', '--follow', '--reverse', '--format=%aN%x09%aE', '--', filePath], { encoding: 'utf8' });
	} catch {
		out = '';
	}
	const seen = new Set<string>();
	const authors: { name: string; email: string }[] = [];
	for (const line of out.split('\n')) {
		const [name, email = ''] = line.split('\t');
		if (!name || BOT.test(name) || seen.has(`${name}\t${email}`)) continue;
		seen.add(`${name}\t${email}`);
		authors.push({ name, email });
	}
	authorCache.set(filePath, authors);
	return authors;
}

function fromEntry(e: CollectionEntry<'contributors'>): Person {
	return { key: e.id, name: e.data.name, login: e.id, role: e.data.role, notes: e.data.notes, contributions: e.data.contributions };
}

/** A person from a GitHub login, or null if they've opted out. */
export async function byLogin(login: string): Promise<Person | null> {
	const e = (await contributors()).find((c) => c.id.toLowerCase() === login.toLowerCase());
	if (e?.data.hidden) return null;
	return e ? fromEntry(e) : { key: login, name: login, login, notes: [], contributions: [] };
}

async function fromGit(a: { name: string; email: string }): Promise<Person | null> {
	const all = await contributors();
	const login = a.email.match(NOREPLY)?.[1];
	const e = all.find((c) => (login && c.id.toLowerCase() === login.toLowerCase()) || c.data.git_names.includes(a.name));
	if (e) return e.data.hidden ? null : fromEntry(e);
	if (login) return { key: login, name: login, login, notes: [], contributions: [] };
	return { key: a.name, name: a.name, notes: [], contributions: [] };
}

function unique(people: (Person | null)[]): Person[] {
	const seen = new Set<string>();
	return people.filter((p): p is Person => !!p && !seen.has(p.key.toLowerCase()) && !!seen.add(p.key.toLowerCase()));
}

export interface Credits {
	authors: Person[];
	reviewers: Person[];
	verifiers: Person[];
}

export async function creditsFor(page: CollectionEntry<'docs'>): Promise<Credits> {
	const atlas = page.data.atlas;
	return {
		authors: unique(await Promise.all(gitAuthors(page.filePath).map(fromGit))),
		reviewers: unique(await Promise.all((atlas?.reviewed_by ?? []).map(byLogin))),
		verifiers: unique(await Promise.all((atlas?.verified_by ?? []).map(byLogin))),
	};
}

export const profileUrl = (p: Person) => (p.login ? `https://github.com/${p.login}` : undefined);

/** Registered contributors, for people with no page credits yet (for example, notes only). */
export async function registered(): Promise<Person[]> {
	return (await contributors()).filter((c) => !c.data.hidden).map(fromEntry);
}
