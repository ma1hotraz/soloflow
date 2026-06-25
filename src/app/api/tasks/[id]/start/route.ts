import type { NextRequest } from "next/server";
import { logTaskEvent } from "@/lib/api/events";
import { recordUserPreference } from "@/lib/api/preferences";
import { isAuthError, json, jsonError, requireUser } from "@/lib/api/http";

type Params = { params: Promise<{ id: string }> };

export async function POST(_req: NextRequest, { params }: Params) {
  const { id } = await params;
  const ctx = await requireUser();
  if (isAuthError(ctx)) return ctx.response;
  const { supabase, user } = ctx;

  const { data: task } = await supabase
    .from("tasks")
    .select("*")
    .eq("user_id", user.id)
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!task) return jsonError("Task not found", 404);

  const wasStuck = !!task.started_at;
  const now = new Date().toISOString();
  const update: Record<string, unknown> = {
    execution_status: "in_progress",
    started_at: task.started_at ?? now,
  };
  if (task.first_action && task.first_action_state === "suggested") {
    update.first_action_state = "accepted";
  }
  const { data: updated, error } = await supabase
    .from("tasks")
    .update(update)
    .eq("user_id", user.id)
    .eq("id", id)
    .select("*")
    .single();
  if (error || !updated) return jsonError(error?.message ?? "Could not start", 500);

  await logTaskEvent(supabase, {
    userId: user.id,
    taskId: id,
    eventType: wasStuck ? "task_resumed" : "task_started",
    source: "user",
    before: task,
    after: { ...updated, was_stuck: wasStuck },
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
  return json({ task: updated });
}
