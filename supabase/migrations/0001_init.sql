-- SoloFlow initial schema (spec sections 04 & 05).
-- Idempotent: safe to re-run. All user tables are RLS-protected and keyed to auth.uid().

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
do $$ begin
  create type execution_status as enum ('to_do', 'in_progress', 'done');
exception when duplicate_object then null; end $$;

do $$ begin
  create type organization_state as enum ('organized', 'needs_details', 'unsorted');
exception when duplicate_object then null; end $$;

do $$ begin
  create type first_action_state as enum ('suggested', 'accepted', 'edited', 'skipped');
exception when duplicate_object then null; end $$;

do $$ begin
  create type focus_session_outcome as enum ('completed', 'stopped');
exception when duplicate_object then null; end $$;

do $$ begin
  create type event_source as enum ('user', 'ai', 'system');
exception when duplicate_object then null; end $$;

do $$ begin
  create type ai_outcome as enum ('success', 'timeout', 'error', 'fallback');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- updated_at helper
-- ---------------------------------------------------------------------------
create or replace function set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- profiles (1:1 with auth.users)
-- ---------------------------------------------------------------------------
create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  timezone text not null default 'UTC',
  business_name text,
  motivation_feedback boolean not null default true,
  shared_model_consent boolean not null default false,
  onboarded boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_profiles_updated_at on profiles;
create trigger trg_profiles_updated_at before update on profiles
  for each row execute function set_updated_at();

-- ---------------------------------------------------------------------------
-- categories (protected Inbox)
-- ---------------------------------------------------------------------------
create table if not exists categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  is_inbox boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists idx_categories_user on categories(user_id);
-- Exactly one Inbox per user.
create unique index if not exists uq_categories_one_inbox
  on categories(user_id) where is_inbox;

-- ---------------------------------------------------------------------------
-- tasks
-- ---------------------------------------------------------------------------
create table if not exists tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  raw_input text not null,
  title text not null,
  category_id uuid references categories(id) on delete set null,
  due_at timestamptz,
  person_client text,
  task_type text,
  notes text,
  first_action text,
  first_action_state first_action_state,
  first_action_shown_at timestamptz,
  starter_minutes integer not null default 5,
  execution_status execution_status not null default 'to_do',
  organization_state organization_state not null default 'unsorted',
  ai_confidence numeric,
  needs_details_fields text[],
  started_at timestamptz,
  completed_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_tasks_user on tasks(user_id);
create index if not exists idx_tasks_user_status on tasks(user_id, execution_status);
create index if not exists idx_tasks_user_org on tasks(user_id, organization_state);
create index if not exists idx_tasks_category on tasks(category_id);

alter table tasks add column if not exists first_action_shown_at timestamptz;

drop trigger if exists trg_tasks_updated_at on tasks;
create trigger trg_tasks_updated_at before update on tasks
  for each row execute function set_updated_at();

-- ---------------------------------------------------------------------------
-- task_ai_runs (audit of every AI attempt)
-- ---------------------------------------------------------------------------
create table if not exists task_ai_runs (
  id uuid primary key default gen_random_uuid(),
  task_id uuid references tasks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  input_snapshot text not null,
  output_json jsonb,
  confidence numeric,
  first_action_confidence numeric,
  latency_ms integer not null default 0,
  outcome ai_outcome not null,
  model text,
  error_code text,
  retry_of_run_id uuid references task_ai_runs(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists idx_ai_runs_task on task_ai_runs(task_id);
create index if not exists idx_ai_runs_user on task_ai_runs(user_id);

-- ---------------------------------------------------------------------------
-- task_events (append-only lifecycle log)
-- ---------------------------------------------------------------------------
create table if not exists task_events (
  id uuid primary key default gen_random_uuid(),
  task_id uuid references tasks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null,
  source event_source not null,
  before_json jsonb,
  after_json jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_events_task on task_events(task_id);
create index if not exists idx_events_user on task_events(user_id);

-- ---------------------------------------------------------------------------
-- focus_sessions
-- ---------------------------------------------------------------------------
create table if not exists focus_sessions (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references tasks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  planned_minutes integer not null default 5,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  outcome focus_session_outcome,
  progress_note text,
  created_at timestamptz not null default now()
);
create index if not exists idx_sessions_user on focus_sessions(user_id);
create index if not exists idx_sessions_task on focus_sessions(task_id);

-- ---------------------------------------------------------------------------
-- milestones (one row per unlocked key per user)
-- ---------------------------------------------------------------------------
create table if not exists milestones (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  key text not null,
  unlocked_at timestamptz not null default now(),
  unique (user_id, key)
);
create index if not exists idx_milestones_user on milestones(user_id);

-- ---------------------------------------------------------------------------
-- user_task_preferences (learned correction/first-action patterns)
-- ---------------------------------------------------------------------------
create table if not exists user_task_preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  pattern_type text not null,
  pattern_key text not null,
  pattern_value jsonb not null,
  weight integer not null default 1,
  updated_at timestamptz not null default now(),
  unique (user_id, pattern_type, pattern_key)
);
create index if not exists idx_prefs_user on user_task_preferences(user_id);

-- ---------------------------------------------------------------------------
-- New-user bootstrap: create profile + seed protected Inbox category
-- ---------------------------------------------------------------------------
create or replace function handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, timezone)
    values (new.id, 'UTC')
    on conflict (id) do nothing;
  insert into public.categories (user_id, name, is_inbox)
    values (new.id, 'Inbox', true)
    on conflict do nothing;
  return new;
end $$;

drop trigger if exists trg_on_auth_user_created on auth.users;
create trigger trg_on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- ---------------------------------------------------------------------------
-- Inbox protection + category-delete reassignment
-- ---------------------------------------------------------------------------
create or replace function protect_and_reassign_category()
returns trigger language plpgsql as $$
declare
  inbox_id uuid;
begin
  if old.is_inbox then
    raise exception 'The Inbox category cannot be deleted';
  end if;
  select id into inbox_id from public.categories
    where user_id = old.user_id and is_inbox limit 1;
  -- Move this category's tasks to Inbox before it disappears.
  update public.tasks set category_id = inbox_id
    where category_id = old.id;
  return old;
end $$;

drop trigger if exists trg_protect_category on categories;
create trigger trg_protect_category before delete on categories
  for each row execute function protect_and_reassign_category();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table profiles enable row level security;
alter table categories enable row level security;
alter table tasks enable row level security;
alter table task_ai_runs enable row level security;
alter table task_events enable row level security;
alter table focus_sessions enable row level security;
alter table milestones enable row level security;
alter table user_task_preferences enable row level security;

-- profiles: owner is auth.uid() = id
drop policy if exists profiles_select on profiles;
create policy profiles_select on profiles for select using (auth.uid() = id);
drop policy if exists profiles_insert on profiles;
create policy profiles_insert on profiles for insert with check (auth.uid() = id);
drop policy if exists profiles_update on profiles;
create policy profiles_update on profiles for update using (auth.uid() = id) with check (auth.uid() = id);

-- Generic owner policies for user_id tables.
do $$
declare t text;
begin
  foreach t in array array[
    'categories','tasks','focus_sessions','milestones','user_task_preferences'
  ] loop
    execute format('drop policy if exists %1$s_select on %1$s;', t);
    execute format('create policy %1$s_select on %1$s for select using (auth.uid() = user_id);', t);
    execute format('drop policy if exists %1$s_insert on %1$s;', t);
    execute format('create policy %1$s_insert on %1$s for insert with check (auth.uid() = user_id);', t);
    execute format('drop policy if exists %1$s_update on %1$s;', t);
    execute format('create policy %1$s_update on %1$s for update using (auth.uid() = user_id) with check (auth.uid() = user_id);', t);
    execute format('drop policy if exists %1$s_delete on %1$s;', t);
    execute format('create policy %1$s_delete on %1$s for delete using (auth.uid() = user_id);', t);
  end loop;
end $$;

-- Append-only tables: select + insert only (no update/delete policies => denied).
drop policy if exists ai_runs_select on task_ai_runs;
create policy ai_runs_select on task_ai_runs for select using (auth.uid() = user_id);
drop policy if exists ai_runs_insert on task_ai_runs;
create policy ai_runs_insert on task_ai_runs for insert with check (auth.uid() = user_id);

drop policy if exists events_select on task_events;
create policy events_select on task_events for select using (auth.uid() = user_id);
drop policy if exists events_insert on task_events;
create policy events_insert on task_events for insert with check (auth.uid() = user_id);
