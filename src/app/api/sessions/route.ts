import type { NextRequest } from "next/server";
import { startSessionSchema } from "@/lib/schemas";
import { logTaskEvent } from "@/lib/api/events";
import { recordUserPreference } from "@/lib/api/preferences";
import { isAuthError, json, jsonError, requireUser } from "@/lib/api/http";

export async function GET(req: NextRequest) {
  const ctx = await requireUser();
  if (isAuthError(ctx)) return ctx.response;
  const { supabase, user } = ctx;
  const url = new URL(req.url);

  let query = supabase
    .from("focus_sessions")
    .select("*")
    .eq("user_id", user.id)
    .order("started_at", { ascending: false })
    .limit(50);
  const taskId = url.searchParams.get("task_id");
  if (taskId) query = query.eq("task_id", taskId);
  if (url.searchParams.get("active") === "true") query = query.is("ended_at", null);

  const { data, error } = await query;
  if (error) return jsonError(error.message, 500);
  return json({ sessions: data ?? [] });
}

export async function POST(req: NextRequest) {
  const ctx = await requireUser();
  if (isAuthError(ctx)) return ctx.response;
  const { supabase, user } = ctx;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError("Invalid JSON body");
  }
  const parsed = startSessionSchema.safeParse(body);
  if (!parsed.success) return jsonError("Validation failed", 422, parsed.error.flatten());
  const { task_id, planned_minutes, continuation } = parsed.data;

  const { data: task } = await supabase
    .from("tasks")
    .select("*")
    .eq("user_id", user.id)
    .eq("id", task_id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!task) return jsonError("Task not found", 404);

  const { data: existingSession } = await supabase
    .from("focus_sessions")
    .select("*")
    .eq("user_id", user.id)
    .eq("task_id", task_id)
    .is("ended_at", null)
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (existingSession) return json({ session: existingSession, reused: true });

  const { data: priorSession } = await supabase
    .from("focus_sessions")
    .select("ended_at, outcome")
    .eq("user_id", user.id)
    .eq("task_id", task_id)
    .not("ended_at", "is", null)
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const nowDate = new Date();
  const priorEndedAt = priorSession?.ended_at
    ? new Date(priorSession.ended_at).getTime()
    : null;
  const genuineReturn = priorSession
    ? priorSession.outcome === "stopped" ||
      (priorEndedAt !== null && nowDate.getTime() - priorEndedAt >= 15 * 60_000)
    : Boolean(task.started_at);
  const wasStuck = !continuation && genuineReturn;
  const now = nowDate.toISOString();

  const { data: session, error } = await supabase
    .from("focus_sessions")
    .insert({ user_id: user.id, task_id, planned_minutes, started_at: now })
    .select("*")
    .single();
  if (error || !session) return jsonError(error?.message ?? "Could not start session", 500);

  const taskUpdate: Record<string, unknown> = {
    execution_status: "in_progress",
    started_at: task.started_at ?? now,
  };
  // Starting a task with the suggested first action is an implicit approval.
  if (task.first_action && task.first_action_state === "suggested") {
    taskUpdate.first_action_state = "accepted";
  }

  const { error: taskError } = await supabase
    .from("tasks")
    .update(taskUpdate)
    .eq("user_id", user.id)
    .eq("id", task_id);
  if (taskError) {
    // Avoid leaving an orphan active session when task state could not update.
    await supabase
      .from("focus_sessions")
      .delete()
      .eq("user_id", user.id)
      .eq("id", session.id);
    return jsonError(taskError.message, 500);
  }

  await logTaskEvent(supabase, {
    userId: user.id,
    taskId: task_id,
    eventType: continuation
      ? "session_continued"
      : wasStuck
        ? "task_resumed"
        : "task_started",
    source: "user",
    before: task,
    after: {
      ...task,
      execution_status: "in_progress",
      started_at: task.started_at ?? now,
      first_action_state:
        task.first_action && task.first_action_state === "suggested"
          ? "accepted"
          : task.first_action_state,
      session_id: session.id,
      planned_minutes,
      was_stuck: wasStuck,
      continuation,
    },
  });

  if (task.first_action && task.first_action_state === "suggested") {
    await recordUserPreference(supabase, {
      task,
      field: "first_action",
      value: task.first_action,
      previousValue: task.first_action,
      patternType: "approved_ai_change",
    });
  }

  return json({ session, reused: false }, 201);
}
