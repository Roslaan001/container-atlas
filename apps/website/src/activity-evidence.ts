import type { ActivityKind } from './activity-kind.ts';
import { normalizePortfolioUrl } from './portfolio.ts';

const KEY = 'atlas.activity-evidence.v1';
const EVENT = 'atlas-activity-evidence';
const FORMAT = 'container-atlas-activity-evidence';
const VERSION = 1;
const MAX_RECORDS = 500;
const MAX_IMPORT_CHARS = 1_000_000;

export type EvidenceActivity = { title: string; criteria: string[]; kind?: ActivityKind };
export type EvidenceCatalog = Readonly<Record<string, Readonly<Record<string, EvidenceActivity>>>>;
export type ActivityEvidence = {
	id: string;
	competencyId: string;
	activityPath: string;
	criteria: string[];
	note: string;
	publicUrl?: string;
	recordedAt: string;
	provenance: 'learner-reported';
};

function read(): ActivityEvidence[] {
	try {
		const value = JSON.parse(localStorage.getItem(KEY) ?? '[]');
		if (!Array.isArray(value)) return [];
		return value.filter((item): item is ActivityEvidence =>
			item && typeof item === 'object' && typeof item.id === 'string' &&
			typeof item.competencyId === 'string' && typeof item.activityPath === 'string' &&
			Array.isArray(item.criteria) && item.criteria.every((criterion: unknown) => typeof criterion === 'string') &&
			typeof item.note === 'string' && (item.publicUrl === undefined || typeof item.publicUrl === 'string') &&
			typeof item.recordedAt === 'string' && Number.isFinite(Date.parse(item.recordedAt)) && item.provenance === 'learner-reported',
		).map((item) => {
			if (!item.publicUrl) return item;
			const checked = normalizePortfolioUrl(item.publicUrl);
			if (!checked.url) { const { publicUrl: _discarded, ...safe } = item; return safe; }
			return { ...item, publicUrl: checked.url };
		});
	} catch { return []; }
}

function save(items: ActivityEvidence[]): boolean {
	try {
		if (items.length) localStorage.setItem(KEY, JSON.stringify(items));
		else localStorage.removeItem(KEY);
	} catch { return false; }
	window.dispatchEvent(new CustomEvent(EVENT));
	return true;
}

export function getActivityEvidence(): ActivityEvidence[] { return read(); }

export function watchActivityEvidence(fn: () => void): void {
	fn();
	window.addEventListener(EVENT, fn);
	window.addEventListener('storage', (event) => { if (event.key === KEY) fn(); });
}

export function clearActivityEvidence(): boolean { return save([]); }

export function addActivityEvidence(input: {
	competencyId: string;
	activityPath: string;
	criteria: string[];
	note: string;
	publicUrl: string;
}, catalog: EvidenceCatalog): { record?: ActivityEvidence; error?: string } {
	const activity = catalog[input.competencyId]?.[input.activityPath];
	if (!activity) return { error: 'Choose a practical activity linked to this competency.' };
	if (read().length >= MAX_RECORDS) return { error: `This browser supports up to ${MAX_RECORDS} activity records. Export and clear older records before adding more.` };
	if (!Array.isArray(input.criteria) || input.criteria.some((criterion) => typeof criterion !== 'string' || !activity.criteria.includes(criterion))) {
		return { error: 'One or more selected assessment criteria are invalid.' };
	}
	const note = input.note.replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
	if (note.length > 1000) return { error: 'Keep the evidence note to 1,000 characters or fewer.' };
	let publicUrl: string | undefined;
	if (input.publicUrl.trim()) {
		const checked = normalizePortfolioUrl(input.publicUrl);
		if (!checked.url) return { error: checked.error };
		publicUrl = checked.url;
	}
	const record: ActivityEvidence = {
		id: globalThis.crypto?.randomUUID?.() ?? `evidence-${Date.now()}-${Math.random().toString(36).slice(2)}`,
		competencyId: input.competencyId,
		activityPath: input.activityPath,
		criteria: [...new Set(input.criteria)],
		note,
		...(publicUrl ? { publicUrl } : {}),
		recordedAt: new Date().toISOString(),
		provenance: 'learner-reported',
	};
	if (!save([...read(), record])) return { error: 'This browser could not save the activity evidence.' };
	return { record };
}

export function removeActivityEvidence(id: string): boolean {
	return save(read().filter((item) => item.id !== id));
}

export function exportActivityEvidence(): string {
	return JSON.stringify({ format: FORMAT, version: VERSION, exportedAt: new Date().toISOString(), evidence: read() }, null, 2);
}

export function importActivityEvidence(serialized: string, catalog: EvidenceCatalog) {
	if (serialized.length > MAX_IMPORT_CHARS) return { imported: 0, ignored: 0, error: 'That activity evidence file is larger than the 1 MB limit.' };
	let parsed: unknown;
	try { parsed = JSON.parse(serialized); } catch { return { imported: 0, ignored: 0, error: 'That file is not valid JSON.' }; }
	if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { imported: 0, ignored: 0, error: 'That is not an activity evidence export.' };
	const body = parsed as { format?: unknown; version?: unknown; evidence?: unknown };
	if (body.format !== FORMAT || body.version !== VERSION || !Array.isArray(body.evidence) || body.evidence.length > MAX_RECORDS) return { imported: 0, ignored: 0, error: 'This activity evidence file has an unsupported format, version or record count.' };
	const next = read();
	const existing = new Set(next.map((item) => item.id));
	let imported = 0;
	let ignored = 0;
	for (const raw of body.evidence) {
		if (next.length >= MAX_RECORDS) { ignored++; continue; }
		if (!raw || typeof raw !== 'object' || Array.isArray(raw)) { ignored++; continue; }
		const item = raw as Partial<ActivityEvidence>;
		const activity = typeof item.competencyId === 'string' && typeof item.activityPath === 'string' ? catalog[item.competencyId]?.[item.activityPath] : undefined;
		if (!activity || typeof item.id !== 'string' || item.id.length > 100 || existing.has(item.id) || !Array.isArray(item.criteria) || item.criteria.some((criterion) => typeof criterion !== 'string' || !activity.criteria.includes(criterion)) || typeof item.note !== 'string' || item.note.length > 1000 || typeof item.recordedAt !== 'string' || !Number.isFinite(Date.parse(item.recordedAt)) || item.provenance !== 'learner-reported') { ignored++; continue; }
		let publicUrl: string | undefined;
		if (item.publicUrl !== undefined) {
			if (typeof item.publicUrl !== 'string') { ignored++; continue; }
			const checked = normalizePortfolioUrl(item.publicUrl);
			if (!checked.url) { ignored++; continue; }
			publicUrl = checked.url;
		}
		next.push({ id: item.id, competencyId: item.competencyId!, activityPath: item.activityPath!, criteria: [...new Set(item.criteria as string[])], note: item.note, ...(publicUrl ? { publicUrl } : {}), recordedAt: item.recordedAt, provenance: 'learner-reported' });
		existing.add(item.id);
		imported++;
	}
	if (imported && !save(next)) return { imported: 0, ignored, error: 'This browser could not save the imported evidence.' };
	return { imported, ignored, error: '' };
}
