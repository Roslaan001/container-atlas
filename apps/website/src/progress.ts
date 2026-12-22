// Your progress on each competency, kept only in this browser (localStorage). No account, nothing sent anywhere.
// Container Atlas is competency-based, so progress is recorded per competency, not per page, and reading a
// page never marks anything: the learner says where they are, against the competency's own outcome.

export const STATES = ['not-started', 'learning', 'practised', 'demonstrated'] as const;
export type State = (typeof STATES)[number];

export const STATE_LABEL: Record<State, string> = {
	'not-started': 'Not started',
	learning: 'Learning',
	practised: 'Practised',
	demonstrated: 'Demonstrated (self-reported)',
};
/** What each state means. Shown wherever progress can be set. */
export const STATE_MEANING: Record<State, string> = {
	'not-started': 'You haven’t looked at it yet.',
	learning: 'You’re reading or watching: the lesson, concept or incident.',
	practised: 'You’ve done it yourself at least once, following the steps: the lab, the commands or the incident’s investigation.',
	demonstrated:
		'You report that you can do the competency’s outcome on your own, without the page, and explain why it works. This is not independently assessed or verified.',
};

const KEY = 'atlas.progress.v1';
const EVENT = 'atlas-progress';
const EXPORT_FORMAT = 'container-atlas-progress';
const EXPORT_VERSION = 1;
const STATE_RANK: Record<State, number> = { 'not-started': 0, learning: 1, practised: 2, demonstrated: 3 };

function read(): Record<string, State> {
	try {
		const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}');
		const out: Record<string, State> = {};
		if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out; // only an object of id → state is valid
		for (const [id, s] of Object.entries(raw)) if ((STATES as readonly string[]).includes(s as string)) out[id] = s as State;
		return out;
	} catch {
		return {}; // storage blocked, private mode or corrupt data: behave as "nothing recorded"
	}
}

export function getAll(): Record<string, State> {
	return read();
}
export function get(id: string): State {
	return read()[id] ?? 'not-started';
}

/** A versioned backup that can be downloaded and imported in another browser. */
export function exportProgress(): string {
	return JSON.stringify(
		{
			format: EXPORT_FORMAT,
			version: EXPORT_VERSION,
			exportedAt: new Date().toISOString(),
			progress: read(),
			// The user can carry the portable backup between devices; it contains no account data.
		},
		null,
		2,
	);
}

/** Merge a portable backup, keeping the more advanced state for competencies recorded in both places. */
export function importProgress(serialized: string, validIds: ReadonlySet<string>) {
	let parsed: unknown;
	try {
		parsed = JSON.parse(serialized);
	} catch {
		return { imported: 0, ignored: 0, error: 'That file is not valid JSON.' };
	}
	if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
		return { imported: 0, ignored: 0, error: 'That file is not a Container Atlas progress export.' };
	}
	const backup = parsed as { format?: unknown; version?: unknown; progress?: unknown };
	if (backup.format !== EXPORT_FORMAT || backup.version !== EXPORT_VERSION) {
		return { imported: 0, ignored: 0, error: 'This progress file has an unsupported format or version.' };
	}
	if (!backup.progress || typeof backup.progress !== 'object' || Array.isArray(backup.progress)) {
		return { imported: 0, ignored: 0, error: 'This progress file has no valid progress map.' };
	}

	const rank: Record<State, number> = { 'not-started': 0, learning: 1, practised: 2, demonstrated: 3 };
	const all = read();
	let imported = 0;
	let ignored = 0;
	for (const [id, value] of Object.entries(backup.progress)) {
		if (!validIds.has(id) || !(STATES as readonly unknown[]).includes(value)) {
			ignored++;
			continue;
		}
		const state = value as State;
		const current = all[id] ?? 'not-started';
		if (rank[state] > rank[current]) {
			all[id] = state;
			imported++;
		} else {
			ignored++;
		}
	}
	try {
		localStorage.setItem(KEY, JSON.stringify(all));
	} catch {
		return { imported: 0, ignored, error: 'This browser won’t save progress (storage is blocked).' };
	}
	window.dispatchEvent(new CustomEvent(EVENT));
	return { imported, ignored, error: '' };
}

/** Returns false if the browser wouldn't store it. */
export function set(id: string, state: State): boolean {
	const all = read();
	if (state === 'not-started') delete all[id];
	else all[id] = state;
	try {
		localStorage.setItem(KEY, JSON.stringify(all));
	} catch {
		return false;
	}
	window.dispatchEvent(new CustomEvent(EVENT));
	return true;
}

/** Merge two self-reported snapshots without downgrading either one. */
export function mergeProgressMaps(local: Readonly<Record<string, State>>, account: Readonly<Record<string, State>>, validIds: ReadonlySet<string>) {
	const merged: Record<string, State> = {};
	for (const source of [local, account]) {
		for (const [id, value] of Object.entries(source)) {
			if (!validIds.has(id) || !(STATES as readonly string[]).includes(value)) continue;
			if (STATE_RANK[value] > STATE_RANK[merged[id] ?? 'not-started']) merged[id] = value;
		}
	}
	return merged;
}

/** Replace this browser's progress with a validated account snapshot. */
export function replaceProgress(progress: Readonly<Record<string, unknown>>, validIds: ReadonlySet<string>): boolean {
	const next: Record<string, State> = {};
	for (const [id, value] of Object.entries(progress)) {
		if (validIds.has(id) && (STATES as readonly unknown[]).includes(value)) next[id] = value as State;
	}
	try {
		if (Object.keys(next).length) localStorage.setItem(KEY, JSON.stringify(next));
		else localStorage.removeItem(KEY);
	} catch {
		return false;
	}
	window.dispatchEvent(new CustomEvent(EVENT));
	return true;
}
export function clear(): boolean {
	try {
		localStorage.removeItem(KEY);
	} catch {
		return false;
	}
	window.dispatchEvent(new CustomEvent(EVENT));
	return true;
}
/** Calls fn now and whenever progress changes, in this tab or another. */
export function watch(fn: () => void) {
	fn();
	window.addEventListener(EVENT, fn);
	window.addEventListener('storage', (e) => e.key === KEY && fn());
}
