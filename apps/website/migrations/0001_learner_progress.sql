CREATE TABLE IF NOT EXISTS learner_progress (
	github_user_id TEXT PRIMARY KEY NOT NULL,
	progress_json TEXT NOT NULL,
	revision INTEGER NOT NULL CHECK (revision > 0),
	updated_at TEXT NOT NULL
);
