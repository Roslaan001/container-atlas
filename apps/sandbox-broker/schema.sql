-- Container Atlas sandbox broker (Cloudflare D1). Apply with:
--   npx wrangler d1 execute atlas-sandbox --remote --file schema.sql

-- The pool of sandbox accounts. Add one row per account in the Sandbox OU:
--   INSERT INTO accounts (id) VALUES ('123456789012');
CREATE TABLE IF NOT EXISTS accounts (
	id TEXT PRIMARY KEY,                            -- AWS account ID
	status TEXT NOT NULL DEFAULT 'available'        -- available | leased | cleaning | quarantined
		CHECK (status IN ('available', 'leased', 'cleaning', 'quarantined')),
	lease_id TEXT,
	note TEXT,                                      -- last cleanup result
	updated_at INTEGER NOT NULL DEFAULT 0           -- ms since epoch
);

CREATE TABLE IF NOT EXISTS leases (
	id TEXT PRIMARY KEY,
	account_id TEXT NOT NULL REFERENCES accounts (id),
	github_id INTEGER NOT NULL,
	github_login TEXT NOT NULL,
	started_at INTEGER NOT NULL,
	expires_at INTEGER NOT NULL,
	ended_at INTEGER,
	end_reason TEXT,                                -- expired | ended | error
	client_ip TEXT                                  -- the address allowed through atlas-alb-public
);

CREATE INDEX IF NOT EXISTS leases_by_user ON leases (github_id, started_at);
CREATE INDEX IF NOT EXISTS leases_by_start ON leases (started_at);
-- One running session per GitHub user, even if two requests race.
CREATE UNIQUE INDEX IF NOT EXISTS one_active_lease ON leases (github_id) WHERE ended_at IS NULL;
