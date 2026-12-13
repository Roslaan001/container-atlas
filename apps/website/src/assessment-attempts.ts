/** Local, low-stakes knowledge assessment results. These never update competency progress. */
export const ASSESSMENT_STORAGE_KEY = 'atlas.assessment-attempts.v1';
export const ASSESSMENT_EVENT = 'atlas-assessment-attempts';
export const MAX_STORED_ATTEMPTS = 100;

export type AssessmentQuestion = {
	id: string;
	type: 'multiple-choice' | 'multiple-select';
	options: { id: string; text: string }[];
	correct_options: string[];
	explanation: string;
};

export type KnowledgeAssessment = {
	id: string;
	version: number;
	passing_score: number;
	questions: AssessmentQuestion[];
};

export type AssessmentAnswers = Record<string, string[]>;

export type QuestionResult = {
	questionId: string;
	correct: boolean;
	selectedOptions: string[];
	correctOptions: string[];
	explanation: string;
};

export type AssessmentGrade = {
	score: number;
	passed: boolean;
	correctCount: number;
	questionCount: number;
	results: QuestionResult[];
};

export type AssessmentAttempt = {
	assessmentId: string;
	version: number;
	submittedAt: string;
	score: number;
	passed: boolean;
	correctCount: number;
	questionCount: number;
};

type StoredAttempts = { format: 'container-atlas-assessment-attempts'; version: 1; attempts: AssessmentAttempt[] };

function sameSet(left: readonly string[], right: readonly string[]) {
	return left.length === right.length && left.every((value) => right.includes(value));
}

/** Each question is equally weighted; multi-select answers require an exact match. */
export function gradeAssessment(assessment: KnowledgeAssessment, answers: AssessmentAnswers): AssessmentGrade {
	const results = assessment.questions.map((question) => {
		const validOptions = new Set(question.options.map((option) => option.id));
		const selectedOptions = [...new Set(answers[question.id] ?? [])].filter((id) => validOptions.has(id));
		const correctOptions = [...question.correct_options];
		return {
			questionId: question.id,
			correct: sameSet(selectedOptions, correctOptions),
			selectedOptions,
			correctOptions,
			explanation: question.explanation,
		};
	});
	const questionCount = results.length;
	const correctCount = results.filter((result) => result.correct).length;
	const score = questionCount ? Math.round((correctCount / questionCount) * 100) : 0;
	return { score, passed: score >= assessment.passing_score, correctCount, questionCount, results };
}

function isAttempt(value: unknown): value is AssessmentAttempt {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
	const item = value as Partial<AssessmentAttempt>;
	return (
		typeof item.assessmentId === 'string' &&
		item.assessmentId.length > 0 &&
		Number.isInteger(item.version) &&
		(item.version ?? 0) > 0 &&
		typeof item.submittedAt === 'string' &&
		Number.isFinite(Date.parse(item.submittedAt)) &&
		Number.isInteger(item.score) &&
		(item.score ?? -1) >= 0 &&
		(item.score ?? 101) <= 100 &&
		typeof item.passed === 'boolean' &&
		Number.isInteger(item.correctCount) &&
		(item.correctCount ?? -1) >= 0 &&
		Number.isInteger(item.questionCount) &&
		(item.questionCount ?? 0) > 0 &&
		(item.correctCount ?? 0) <= (item.questionCount ?? 0)
	);
}

function read(): AssessmentAttempt[] {
	try {
		const raw = JSON.parse(localStorage.getItem(ASSESSMENT_STORAGE_KEY) ?? 'null') as Partial<StoredAttempts> | null;
		if (!raw || raw.format !== 'container-atlas-assessment-attempts' || raw.version !== 1 || !Array.isArray(raw.attempts)) return [];
		return raw.attempts.filter(isAttempt).slice(-MAX_STORED_ATTEMPTS);
	} catch {
		return [];
	}
}

export function getAttempts(assessmentId?: string): AssessmentAttempt[] {
	const attempts = read();
	return assessmentId ? attempts.filter((attempt) => attempt.assessmentId === assessmentId) : attempts;
}

/** Persists a score summary only; selected answers and free text are not retained. */
export function recordAttempt(
	assessment: KnowledgeAssessment,
	grade: AssessmentGrade,
	submittedAt = new Date(),
): boolean {
	const attempt: AssessmentAttempt = {
		assessmentId: assessment.id,
		version: assessment.version,
		submittedAt: submittedAt.toISOString(),
		score: grade.score,
		passed: grade.passed,
		correctCount: grade.correctCount,
		questionCount: grade.questionCount,
	};
	const attempts = [...read(), attempt].slice(-MAX_STORED_ATTEMPTS);
	const saved: StoredAttempts = { format: 'container-atlas-assessment-attempts', version: 1, attempts };
	try {
		localStorage.setItem(ASSESSMENT_STORAGE_KEY, JSON.stringify(saved));
	} catch {
		return false;
	}
	window.dispatchEvent(new CustomEvent(ASSESSMENT_EVENT));
	return true;
}

export function clearAttempts(assessmentId?: string): boolean {
	const remaining = assessmentId ? read().filter((attempt) => attempt.assessmentId !== assessmentId) : [];
	const saved: StoredAttempts = { format: 'container-atlas-assessment-attempts', version: 1, attempts: remaining };
	try {
		localStorage.setItem(ASSESSMENT_STORAGE_KEY, JSON.stringify(saved));
	} catch {
		return false;
	}
	window.dispatchEvent(new CustomEvent(ASSESSMENT_EVENT));
	return true;
}

export function watchAttempts(fn: () => void) {
	fn();
	window.addEventListener(ASSESSMENT_EVENT, fn);
	window.addEventListener('storage', (event) => {
		if (event.key === ASSESSMENT_STORAGE_KEY) fn();
	});
}
