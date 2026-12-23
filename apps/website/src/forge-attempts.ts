import type { ScenarioId } from './forge/scenarios';

export type ForgeAttempt = {
	scenarioId: ScenarioId;
	scenarioVersion: number;
	submittedAt: string;
	score: number;
	competencyIds: string[];
};

const KEY = 'container-atlas-forge-attempts-v1';
const MAX_ATTEMPTS = 100;
const SCENARIO_IDS = new Set<ScenarioId>([
	'k8s-crashloop', 'ecs-health-check', 'resource-exhaustion', 'k8s-storage', 'container-security',
]);

function validAttempt(value: unknown): value is ForgeAttempt {
	if (!value || typeof value !== 'object') return false;
	const item = value as Partial<ForgeAttempt>;
	return typeof item.scenarioId === 'string' && SCENARIO_IDS.has(item.scenarioId as ScenarioId) &&
		Number.isInteger(item.scenarioVersion) && (item.scenarioVersion ?? 0) > 0 &&
		typeof item.submittedAt === 'string' && Number.isFinite(Date.parse(item.submittedAt)) &&
		Number.isInteger(item.score) && (item.score ?? -1) >= 0 && (item.score ?? 101) <= 100 &&
		Array.isArray(item.competencyIds) && item.competencyIds.length <= 20 &&
		item.competencyIds.every((id) => typeof id === 'string' && id.length > 0 && id.length <= 160);
}

export function readForgeAttempts(storage: Pick<Storage, 'getItem'> = localStorage): ForgeAttempt[] {
	try {
		const parsed: unknown = JSON.parse(storage.getItem(KEY) ?? '[]');
		if (!Array.isArray(parsed)) return [];
		return parsed.filter(validAttempt).slice(-MAX_ATTEMPTS);
	} catch {
		return [];
	}
}

export function recordForgeAttempt(attempt: ForgeAttempt, storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage): boolean {
	if (!validAttempt(attempt)) return false;
	try {
		const attempts = readForgeAttempts(storage);
		storage.setItem(KEY, JSON.stringify([...attempts, attempt].slice(-MAX_ATTEMPTS)));
		return true;
	} catch {
		return false;
	}
}

export function clearForgeAttempts(storage: Pick<Storage, 'removeItem'> = localStorage): void {
	try { storage.removeItem(KEY); } catch { /* Storage can be unavailable in private browsing. */ }
}
