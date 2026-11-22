// Your progress on each competency, kept only in this browser (localStorage). No account, nothing sent anywhere.
// Container Atlas is competency-based, so progress is recorded per competency, not per page, and reading a
// page never marks anything: the learner says where they are, against the competency's own outcome.

export const STATES = ['not-started', 'learning', 'practised', 'demonstrated'] as const;
export type State = (typeof STATES)[number];

export const STATE_LABEL: Record<State, string> = {
	'not-started': 'Not started',
	learning: 'Learning',
	practised: 'Practised',
	demonstrated: 'Demonstrated',
};
/** What each state means. Shown wherever progress can be set. */
export const STATE_MEANING: Record<State, string> = {
	'not-started': 'You haven’t looked at it yet.',
	learning: 'You’re reading or watching: the lesson, concept or incident.',
	practised: 'You’ve done it yourself at least once, following the steps: the lab, the commands or the incident’s investigation.',
	demonstrated: 'You can do the competency’s outcome on your own, without the page, and explain why it works.',
};

const KEY = 'atlas.progress.v1';
const EVENT = 'atlas-progress';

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
