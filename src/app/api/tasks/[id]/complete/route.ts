import type { NextRequest } from "next/server";
import { logTaskEvent } from "@/lib/api/events";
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
  if (task.execution_status === "done") return json({ task });

  const { data: updated, error } = await supabase
    .from("tasks")
    .update({ execution_status: "done", completed_at: new Date().toISOString() })
    .eq("user_id", user.id)
    .eq("id", id)
    .select("*")
    .single();
  if (error || !updated) return jsonError(error?.message ?? "Could not complete", 500);

  await logTaskEvent(supabase, {
    userId: user.id,
    taskId: id,
    eventType: "task_completed",
    source: "user",
    before: task,
    after: updated,
  });
  return json({ task: updated });
}
