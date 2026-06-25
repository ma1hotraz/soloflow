import { startOfWeekInTimeZone } from "@/lib/time";
import { isAuthError, json, jsonError, requireUser } from "@/lib/api/http";

export async function GET() {
  const ctx = await requireUser();
  if (isAuthError(ctx)) return ctx.response;
  const { supabase, user } = ctx;

  const { data: profile } = await supabase
    .from("profiles")
    .select("timezone")
    .eq("id", user.id)
    .maybeSingle();
  const timezone = profile?.timezone ?? "UTC";
  const weekStart = startOfWeekInTimeZone(timezone);

  const [startedEvents, resumedEvents, completed, sessions, smallSteps, milestones] = await Promise.all([
    supabase
      .from("task_events")
      .select("task_id")
      .eq("user_id", user.id)
      .eq("event_type", "task_started")
      .gte("created_at", weekStart),
    supabase
      .from("task_events")
      .select("task_id")
      .eq("user_id", user.id)
      .eq("event_type", "task_resumed")
      .gte("created_at", weekStart),
    supabase
      .from("tasks")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .gte("completed_at", weekStart),
    supabase
      .from("focus_sessions")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .gte("started_at", weekStart),
    supabase
      .from("task_events")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("event_type", "small_step_completed")
      .gte("created_at", weekStart),
    supabase
      .from("milestones")
      .select("*")
      .eq("user_id", user.id)
      .order("unlocked_at", { ascending: false }),
  ]);

  const errors = [
    startedEvents.error,
    resumedEvents.error,
    completed.error,
    sessions.error,
    smallSteps.error,
    milestones.error,
  ].filter(Boolean);
  if (errors.length > 0) return jsonError(errors[0]?.message ?? "Could not load reflection", 500);

  return json({
    week_start: weekStart,
    timezone,
    tasks_started: new Set((startedEvents.data ?? []).map((event) => event.task_id)).size,
    tasks_resumed: new Set((resumedEvents.data ?? []).map((event) => event.task_id)).size,
    small_steps_completed: smallSteps.count ?? 0,
    tasks_completed: completed.count ?? 0,
    sessions: sessions.count ?? 0,
    milestones: milestones.data ?? [],
  });
}
