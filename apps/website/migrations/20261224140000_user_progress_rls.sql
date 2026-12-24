-- Amplify Auth (GitHub-only) backed progress table with Postgres Row Level Security.
-- Keeps the earlier learner_progress migration untouched to avoid checksum drift.
create table public.user_progress (
	user_id uuid primary key default auth.uid(),
	progress_json jsonb not null default '{}'::jsonb,
	revision integer not null default 1 check (revision > 0),
	updated_at timestamptz not null default now()
);

alter table public.user_progress enable row level security;

-- Column-level insert/update grants prevent callers from attempting to write user_id directly;
-- the owner is pinned by default auth.uid() and enforced by RLS on every operation.
grant select, delete on public.user_progress to authenticated;
grant insert (progress_json, revision, updated_at), update (progress_json, revision, updated_at) on public.user_progress to authenticated;

create policy user_progress_select_own
	on public.user_progress
	for select
	to authenticated
	using ((select auth.uid()) = user_id);

create policy user_progress_insert_own
	on public.user_progress
	for insert
	to authenticated
	with check ((select auth.uid()) = user_id);

create policy user_progress_update_own
	on public.user_progress
	for update
	to authenticated
	using ((select auth.uid()) = user_id)
	with check ((select auth.uid()) = user_id);

create policy user_progress_delete_own
	on public.user_progress
	for delete
	to authenticated
	using ((select auth.uid()) = user_id);
