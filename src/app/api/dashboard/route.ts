import { startOfDayInTimeZone } from "@/lib/time";
import { isAuthError, json, jsonError, requireUser } from "@/lib/api/http";

export async function GET() {
  const ctx = await requireUser();
  if (isAuthError(ctx)) return ctx.response;
  const { supabase, user } = ctx;

  const { data: profile } = await supabase
    .from("profiles")
    .select("timezone, motivation_feedback")
    .eq("id", user.id)
    .maybeSingle();
  const timezone = profile?.timezone ?? "UTC";
  const todayIso = startOfDayInTimeZone(timezone);

  const [
    inProgress,
    recent,
    organized,
    needsDetails,
    unsorted,
    active,
    inbox,
    startEvents,
    smallStepEvents,
    resumedEvents,
    sessionsToday,
    completedToday,
    milestones,
  ] = await Promise.all([
    supabase
      .from("tasks")
      .select("*")
      .eq("user_id", user.id)
      .eq("execution_status", "in_progress")
      .is("deleted_at", null)
      .order("started_at", { ascending: false }),
    supabase
      .from("tasks")
      .select("*")
      .eq("user_id", user.id)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(5),
    supabase
      .from("tasks")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("organization_state", "organized")
      .is("deleted_at", null)
      .neq("execution_status", "done"),
    supabase
      .from("tasks")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("organization_state", "needs_details")
      .is("deleted_at", null)
      .neq("execution_status", "done"),
    supabase
      .from("tasks")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("organization_state", "unsorted")
      .is("deleted_at", null)
      .neq("execution_status", "done"),
    supabase
      .from("tasks")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .is("deleted_at", null)
      .neq("execution_status", "done"),
    supabase
      .from("categories")
      .select("id")
      .eq("user_id", user.id)
      .eq("is_inbox", true)
      .maybeSingle(),
    supabase
      .from("task_events")
      .select("task_id")
      .eq("user_id", user.id)
      .eq("event_type", "task_started")
      .gte("created_at", todayIso),
    supabase
      .from("task_events")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("event_type", "small_step_completed")
      .gte("created_at", todayIso),
    supabase
      .from("task_events")
      .select("task_id")
      .eq("user_id", user.id)
      .eq("event_type", "task_resumed")
      .gte("created_at", todayIso),
    supabase
      .from("focus_sessions")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .gte("started_at", todayIso),
    supabase
      .from("tasks")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .gte("completed_at", todayIso),
    supabase
      .from("milestones")
      .select("*")
      .eq("user_id", user.id)
      .order("unlocked_at", { ascending: false })
      .limit(4),
  ]);

  const errors = [
    inProgress.error,
    recent.error,
    organized.error,
    needsDetails.error,
    unsorted.error,
    active.error,
    inbox.error,
    startEvents.error,
    smallStepEvents.error,
    resumedEvents.error,
    sessionsToday.error,
    completedToday.error,
    milestones.error,
  ].filter(Boolean);
  if (errors.length > 0) return jsonError(errors[0]?.message ?? "Could not load dashboard", 500);

  let openInbox = 0;
  if (inbox.data?.id) {
    const { count, error } = await supabase
      .from("tasks")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("category_id", inbox.data.id)
      .is("deleted_at", null)
      .neq("execution_status", "done");
    if (error) return jsonError(error.message, 500);
    openInbox = count ?? 0;
  }

  const activeCount = active.count ?? 0;
  const organizedCount = organized.count ?? 0;
  return json({
    in_progress: inProgress.data ?? [],
    recent_tasks: recent.data ?? [],
    todays_progress: {
      tasks_started: new Set((startEvents.data ?? []).map((event) => event.task_id)).size,
      small_steps_completed: smallStepEvents.count ?? 0,
      resumed_tasks: new Set((resumedEvents.data ?? []).map((event) => event.task_id)).size,
      focus_sessions: sessionsToday.count ?? 0,
      tasks_completed: completedToday.count ?? 0,
    },
    clarity_score: activeCount === 0 ? 100 : Math.round((organizedCount / activeCount) * 100),
    state_counts: {
      organized: organizedCount,
      needs_details: needsDetails.count ?? 0,
      unsorted: unsorted.count ?? 0,
    },
    needs_details_count: needsDetails.count ?? 0,
    unsorted_count: unsorted.count ?? 0,
    inbox_open_count: openInbox,
    milestones: milestones.data ?? [],
    timezone,
    motivation_feedback: profile?.motivation_feedback ?? true,
  });
}
