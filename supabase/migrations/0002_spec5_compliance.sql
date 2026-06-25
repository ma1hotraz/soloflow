-- SoloFlow Spec 5 compliance hardening.
-- Safe to apply after 0001_init.sql.

-- ---------------------------------------------------------------------------
-- Backfill bootstrap records for users created before the bootstrap trigger.
-- ---------------------------------------------------------------------------
insert into public.profiles (id, timezone)
select id, 'UTC' from auth.users
on conflict (id) do nothing;

insert into public.categories (user_id, name, is_inbox)
select u.id, 'Inbox', true
from auth.users u
where not exists (
  select 1 from public.categories c
  where c.user_id = u.id and c.is_inbox
);

-- ---------------------------------------------------------------------------
-- Additional fields and integrity constraints
-- ---------------------------------------------------------------------------
alter table focus_sessions add column if not exists elapsed_seconds integer;
alter table task_ai_runs add column if not exists first_action_shown boolean not null default false;

alter table tasks drop constraint if exists tasks_starter_minutes_check;
alter table tasks add constraint tasks_starter_minutes_check
  check (starter_minutes between 1 and 60);

alter table focus_sessions drop constraint if exists focus_sessions_planned_minutes_check;
alter table focus_sessions add constraint focus_sessions_planned_minutes_check
  check (planned_minutes between 1 and 60);

alter table focus_sessions drop constraint if exists focus_sessions_elapsed_seconds_check;
alter table focus_sessions add constraint focus_sessions_elapsed_seconds_check
  check (elapsed_seconds is null or elapsed_seconds >= 0);

-- ---------------------------------------------------------------------------
-- Cross-user relationship ownership guards.
-- RLS protects rows; these triggers additionally prevent a user's row from
-- referencing another user's category/task/run by a guessed UUID.
-- ---------------------------------------------------------------------------
create or replace function assert_task_category_owner()
returns trigger language plpgsql as $$
begin
  if new.category_id is not null and not exists (
    select 1 from public.categories c
    where c.id = new.category_id and c.user_id = new.user_id
  ) then
    raise exception 'Category does not belong to task owner';
  end if;
  return new;
end $$;

drop trigger if exists trg_task_category_owner on tasks;
create trigger trg_task_category_owner
  before insert or update of category_id, user_id on tasks
  for each row execute function assert_task_category_owner();

create or replace function assert_child_task_owner()
returns trigger language plpgsql as $$
begin
  if new.task_id is not null and not exists (
    select 1 from public.tasks t
    where t.id = new.task_id and t.user_id = new.user_id
  ) then
    raise exception 'Task does not belong to row owner';
  end if;
  return new;
end $$;

drop trigger if exists trg_ai_run_task_owner on task_ai_runs;
create trigger trg_ai_run_task_owner
  before insert or update of task_id, user_id on task_ai_runs
  for each row execute function assert_child_task_owner();

drop trigger if exists trg_event_task_owner on task_events;
create trigger trg_event_task_owner
  before insert or update of task_id, user_id on task_events
  for each row execute function assert_child_task_owner();

drop trigger if exists trg_session_task_owner on focus_sessions;
create trigger trg_session_task_owner
  before insert or update of task_id, user_id on focus_sessions
  for each row execute function assert_child_task_owner();

create or replace function assert_retry_run_owner()
returns trigger language plpgsql as $$
begin
  if new.retry_of_run_id is not null and not exists (
    select 1 from public.task_ai_runs r
    where r.id = new.retry_of_run_id and r.user_id = new.user_id
  ) then
    raise exception 'Retry run does not belong to row owner';
  end if;
  return new;
end $$;

drop trigger if exists trg_retry_run_owner on task_ai_runs;
create trigger trg_retry_run_owner
  before insert or update of retry_of_run_id, user_id on task_ai_runs
  for each row execute function assert_retry_run_owner();

-- ---------------------------------------------------------------------------
-- Inbox protection and account-deletion-safe category reassignment.
-- ---------------------------------------------------------------------------
create or replace function protect_category_identity()
returns trigger language plpgsql as $$
begin
  if new.user_id <> old.user_id then
    raise exception 'Category owner cannot be changed';
  end if;
  if new.is_inbox <> old.is_inbox then
    raise exception 'Inbox identity cannot be changed';
  end if;
  return new;
end $$;

drop trigger if exists trg_protect_category_identity on categories;
create trigger trg_protect_category_identity
  before update of user_id, is_inbox on categories
  for each row execute function protect_category_identity();

create or replace function protect_and_reassign_category()
returns trigger language plpgsql security definer set search_path = public, auth as $$
declare
  inbox_id uuid;
begin
  -- During auth.users cascade deletion the owner row is already disappearing.
  -- Allow every category (including Inbox) to cascade without reassignment.
  if not exists (select 1 from auth.users where id = old.user_id) then
    return old;
  end if;

  if old.is_inbox then
    raise exception 'The Inbox category cannot be deleted';
  end if;

  select id into inbox_id from public.categories
    where user_id = old.user_id and is_inbox limit 1;

  if inbox_id is null then
    raise exception 'Inbox category is missing';
  end if;

  -- Only active tasks move to Inbox. Completed/deleted history keeps no stale
  -- category reference and is set NULL by the existing FK on delete.
  update public.tasks
     set category_id = inbox_id
   where category_id = old.id
     and deleted_at is null
     and execution_status <> 'done';
  return old;
end $$;

-- Replace generic category policies with policies that also protect is_inbox.
drop policy if exists categories_select on categories;
create policy categories_select on categories for select
  using (auth.uid() = user_id);

drop policy if exists categories_insert on categories;
create policy categories_insert on categories for insert
  with check (auth.uid() = user_id and is_inbox = false);

drop policy if exists categories_update on categories;
create policy categories_update on categories for update
  using (auth.uid() = user_id and is_inbox = false)
  with check (auth.uid() = user_id and is_inbox = false);

drop policy if exists categories_delete on categories;
create policy categories_delete on categories for delete
  using (auth.uid() = user_id and is_inbox = false);

-- ---------------------------------------------------------------------------
-- Atomic, user-scoped preference learning.
-- ---------------------------------------------------------------------------
create or replace function upsert_user_task_preference(
  p_pattern_type text,
  p_pattern_key text,
  p_pattern_value jsonb
)
returns public.user_task_preferences
language plpgsql
security invoker
set search_path = public
as $$
declare
  result public.user_task_preferences;
begin
  insert into public.user_task_preferences (
    user_id, pattern_type, pattern_key, pattern_value, weight, updated_at
  ) values (
    auth.uid(), p_pattern_type, p_pattern_key, p_pattern_value, 1, now()
  )
  on conflict (user_id, pattern_type, pattern_key)
  do update set
    pattern_value = excluded.pattern_value,
    weight = public.user_task_preferences.weight + 1,
    updated_at = now()
  returning * into result;
  return result;
end $$;

grant execute on function upsert_user_task_preference(text, text, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Reliable, non-blocking milestones implemented inside the database.
-- ---------------------------------------------------------------------------
create or replace function unlock_milestone(p_user_id uuid, p_key text)
returns void language sql security definer set search_path = public as $$
  insert into public.milestones(user_id, key)
  values (p_user_id, p_key)
  on conflict (user_id, key) do nothing;
$$;

create or replace function milestone_on_task_start()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.started_at is not null and old.started_at is null then
    perform public.unlock_milestone(new.user_id, 'first_task_started');
  end if;
  return new;
end $$;

drop trigger if exists trg_milestone_task_start on tasks;
create trigger trg_milestone_task_start
  after update of started_at on tasks
  for each row execute function milestone_on_task_start();

create or replace function milestone_on_session_start()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  prior_outcome public.focus_session_outcome;
  prior_ended_at timestamptz;
begin
  perform public.unlock_milestone(new.user_id, 'first_task_started');
  select outcome, ended_at into prior_outcome, prior_ended_at
    from public.focus_sessions
   where user_id = new.user_id
     and task_id = new.task_id
     and id <> new.id
   order by started_at desc
   limit 1;
  if prior_outcome = 'stopped'
     or (prior_ended_at is not null and prior_ended_at <= new.started_at - interval '15 minutes') then
    perform public.unlock_milestone(new.user_id, 'returned_to_stuck_task');
  end if;
  return new;
end $$;

drop trigger if exists trg_milestone_session_start on focus_sessions;
create trigger trg_milestone_session_start
  after insert on focus_sessions
  for each row execute function milestone_on_session_start();

create or replace function milestone_on_small_step()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  completed_count integer;
begin
  if new.outcome = 'completed' and (old.outcome is distinct from new.outcome) then
    select count(*) into completed_count
      from public.focus_sessions
     where user_id = new.user_id and outcome = 'completed';
    if completed_count >= 5 then
      perform public.unlock_milestone(new.user_id, 'five_small_steps_completed');
    end if;
  end if;
  return new;
end $$;

drop trigger if exists trg_milestone_small_step on focus_sessions;
create trigger trg_milestone_small_step
  after update of outcome on focus_sessions
  for each row execute function milestone_on_small_step();

create or replace function evaluate_inbox_cleared(p_user_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  inbox_id uuid;
  active_count integer;
  task_count integer;
begin
  -- Do not create milestones while this user's auth row is cascading away.
  if not exists (select 1 from auth.users where id = p_user_id) then
    return;
  end if;

  select id into inbox_id from public.categories
   where user_id = p_user_id and is_inbox limit 1;
  if inbox_id is null then return; end if;

  select count(*) into active_count from public.tasks
   where user_id = p_user_id
     and category_id = inbox_id
     and deleted_at is null
     and execution_status <> 'done';

  select count(*) into task_count from public.tasks
   where user_id = p_user_id;

  if active_count = 0 and task_count > 0 then
    perform public.unlock_milestone(p_user_id, 'inbox_cleared');
  end if;
end $$;

create or replace function milestone_check_inbox_from_task()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    perform public.evaluate_inbox_cleared(old.user_id);
    return old;
  end if;
  perform public.evaluate_inbox_cleared(new.user_id);
  return new;
end $$;

-- No INSERT trigger: task creation must never wait on gamification logic.
-- Inbox Cleared can only become true after a task is moved, completed, deleted,
-- or otherwise updated, so update/delete triggers are sufficient.

drop trigger if exists trg_milestone_inbox_task_update on tasks;
create trigger trg_milestone_inbox_task_update
  after update of category_id, execution_status, deleted_at on tasks
  for each row execute function milestone_check_inbox_from_task();

drop trigger if exists trg_milestone_inbox_task_delete on tasks;
create trigger trg_milestone_inbox_task_delete
  after delete on tasks
  for each row execute function milestone_check_inbox_from_task();
