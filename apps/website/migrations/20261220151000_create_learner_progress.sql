create table public.learner_progress (
	github_user_id text primary key,
	progress_json jsonb not null default '{}'::jsonb,
	revision integer not null default 1 check (revision > 0),
	updated_at timestamptz not null default now()
);

alter table public.learner_progress enable row level security;

-- GitHub OAuth is handled by the Astro server route. The route signs AWS requests
-- as service_role; browser roles have no grants or policies on this table.
grant select, insert, update, delete on public.learner_progress to service_role;
