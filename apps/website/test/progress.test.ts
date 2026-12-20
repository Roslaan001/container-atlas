// Progress tracking (src/progress.ts) in a stand-in browser: working storage, corrupt data, no storage at all,
// storage that throws, and the cross-tab "storage" event. Browser storage is never assumed to work.
import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';
import { STATES, STATE_LABEL, STATE_MEANING, clear, get, getAll, mergeProgressMaps, replaceProgress, set, watch, type State } from '../src/progress.ts';

const KEY = 'atlas.progress.v1';

class MemoryStorage {
	data = new Map<string, string>();
	getItem(k: string) {
		return this.data.has(k) ? this.data.get(k)! : null;
	}
	setItem(k: string, v: string) {
		this.data.set(k, String(v));
	}
	removeItem(k: string) {
		this.data.delete(k);
	}
}
/** Storage that refuses everything, like Safari's private mode used to, or a full quota. */
class ThrowingStorage {
	getItem(): string | null {
		throw new DOMException('denied', 'SecurityError');
	}
	setItem() {
		throw new DOMException('quota', 'QuotaExceededError');
	}
	removeItem() {
		throw new DOMException('denied', 'SecurityError');
	}
}

let store: MemoryStorage;
let events: string[];
function useStorage(s: unknown) {
	Object.defineProperty(globalThis, 'localStorage', { value: s, configurable: true, writable: true });
}
function removeStorage() {
	Object.defineProperty(globalThis, 'localStorage', { value: undefined, configurable: true, writable: true });
	delete (globalThis as { localStorage?: unknown }).localStorage;
}

beforeEach(() => {
	store = new MemoryStorage();
	useStorage(store);
	const win = new EventTarget();
	events = [];
	win.addEventListener('atlas-progress', () => events.push('atlas-progress'));
	Object.defineProperty(globalThis, 'window', { value: win, configurable: true, writable: true });
});

describe('states', () => {
	test('there are exactly four, in order, each with a label and a meaning', () => {
		assert.deepEqual([...STATES], ['not-started', 'learning', 'practised', 'demonstrated']);
		assert.deepEqual(Object.values(STATE_LABEL), ['Not started', 'Learning', 'Practised', 'Demonstrated (self-reported)']);
		assert.match(STATE_MEANING.demonstrated, /not independently assessed or verified/i);
		for (const s of STATES) assert.ok(STATE_MEANING[s].length > 10, s);
	});
	test('a competency nobody has touched is Not started', () => {
		assert.equal(get('eks.diagnose.crashloop'), 'not-started');
		assert.deepEqual(getAll(), {});
	});
	test('every transition between the four states is allowed and stored', () => {
		const id = 'ecs.deploy.express';
		for (const from of STATES) {
			for (const to of STATES) {
				assert.equal(set(id, from), true);
				assert.equal(set(id, to), true);
				assert.equal(get(id), to, `${from} -> ${to}`);
			}
		}
	});
	test('Not started is stored as no entry at all', () => {
		set('a', 'practised');
		set('a', 'not-started');
		assert.deepEqual(JSON.parse(store.getItem(KEY)!), {});
	});
});

describe('persistence', () => {
	test('progress is written to localStorage and read back, as a fresh page load would', () => {
		set('a', 'learning');
		set('b', 'demonstrated');
		assert.deepEqual(JSON.parse(store.getItem(KEY)!), { a: 'learning', b: 'demonstrated' });
		// A new page load reads only storage: simulate it by keeping the stored JSON and nothing else.
		const saved = store.getItem(KEY)!;
		store = new MemoryStorage();
		store.setItem(KEY, saved);
		useStorage(store);
		assert.deepEqual(getAll(), { a: 'learning', b: 'demonstrated' });
	});
	test('account snapshots replace only recognized competency states', () => {
		set('old', 'demonstrated');
		assert.equal(replaceProgress({ known: 'learning', unknown: 'practised', invalid: 'mastered' }, new Set(['known', 'invalid'])), true);
		assert.deepEqual(getAll(), { known: 'learning' });
		assert.deepEqual(events, ['atlas-progress', 'atlas-progress']);
	});
	test('account merge keeps the more advanced report for each recognized competency', () => {
		assert.deepEqual(mergeProgressMaps(
			{ first: 'practised', second: 'learning', unknown: 'demonstrated' },
			{ first: 'learning', second: 'demonstrated', third: 'learning' },
			new Set(['first', 'second', 'third']),
		), { first: 'practised', second: 'demonstrated', third: 'learning' });
	});
	test('clearing removes everything', () => {
		set('a', 'practised');
		assert.equal(clear(), true);
		assert.equal(store.getItem(KEY), null);
		assert.equal(get('a'), 'not-started');
	});
	test('changes notify the page', () => {
		set('a', 'learning');
		clear();
		assert.deepEqual(events, ['atlas-progress', 'atlas-progress']);
	});
});

describe('bad stored data', () => {
	const cases: [string, string, Record<string, State>][] = [
		['not JSON', '{oops', {}],
		['JSON null', 'null', {}],
		['a JSON string', '"practised"', {}],
		['a JSON array', '["learning"]', {}],
		['unknown states', '{"a":"mastered","b":"learning","c":3,"d":null}', { b: 'learning' }],
	];
	for (const [name, raw, expected] of cases) {
		test(`${name}: treated as no progress, valid entries kept`, () => {
			store.setItem(KEY, raw);
			assert.deepEqual(getAll(), expected);
			assert.equal(get('a'), expected.a ?? 'not-started');
		});
	}
	test('setting a value over corrupt data repairs the stored value', () => {
		store.setItem(KEY, '{"a":"mastered","b":"learning"}');
		set('c', 'practised');
		assert.deepEqual(JSON.parse(store.getItem(KEY)!), { b: 'learning', c: 'practised' });
	});
});

describe('storage that is missing or refuses', () => {
	test('no localStorage at all: nothing recorded, saving reports failure, nothing throws', () => {
		removeStorage();
		assert.equal(typeof (globalThis as { localStorage?: unknown }).localStorage, 'undefined');
		assert.deepEqual(getAll(), {});
		assert.equal(get('a'), 'not-started');
		assert.equal(set('a', 'learning'), false);
		assert.equal(clear(), false);
		assert.deepEqual(events, [], 'no change event when nothing was saved');
	});
	test('localStorage that throws on every call: same, nothing throws', () => {
		useStorage(new ThrowingStorage());
		assert.deepEqual(getAll(), {});
		assert.equal(set('a', 'learning'), false);
		assert.equal(clear(), false);
		assert.deepEqual(events, []);
	});
	test('storage that reads but refuses writes (quota full): saving reports failure, old data stays readable', () => {
		store.setItem(KEY, '{"a":"learning"}');
		store.setItem = () => {
			throw new DOMException('quota', 'QuotaExceededError');
		};
		assert.equal(set('a', 'practised'), false);
		assert.equal(get('a'), 'learning');
	});
});

describe('watching for changes', () => {
	test('runs once at once, again on a change in this tab, and on a change from another tab', () => {
		let calls = 0;
		watch(() => calls++);
		assert.equal(calls, 1, 'called immediately');
		set('a', 'learning');
		assert.equal(calls, 2, 'called after a change in this tab');
		// Another tab writing the same key fires a "storage" event here.
		window.dispatchEvent(Object.assign(new Event('storage'), { key: KEY }));
		assert.equal(calls, 3, 'called after a change in another tab');
		window.dispatchEvent(Object.assign(new Event('storage'), { key: 'something-else' }));
		assert.equal(calls, 3, 'other keys are ignored');
	});
});
