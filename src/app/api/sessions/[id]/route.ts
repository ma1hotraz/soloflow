import type { NextRequest } from "next/server";
import { stopSessionSchema } from "@/lib/schemas";
import { logTaskEvent } from "@/lib/api/events";
import { isAuthError, json, jsonError, requireUser } from "@/lib/api/http";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: Params) {
  const { id } = await params;
  const ctx = await requireUser();
  if (isAuthError(ctx)) return ctx.response;
  const { supabase, user } = ctx;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError("Invalid JSON body");
  }
  const parsed = stopSessionSchema.safeParse(body);
  if (!parsed.success) return jsonError("Validation failed", 422, parsed.error.flatten());

  const { data: session } = await supabase
    .from("focus_sessions")
    .select("*")
    .eq("user_id", user.id)
    .eq("id", id)
    .maybeSingle();
  if (!session) return jsonError("Session not found", 404);
  if (session.ended_at) return json({ session });

  const endedAt = new Date();
  const measured = Math.max(
    0,
    Math.round((endedAt.getTime() - new Date(session.started_at).getTime()) / 1000),
  );
  const elapsedSeconds = parsed.data.elapsed_seconds ?? measured;

  const { data: updated, error } = await supabase
    .from("focus_sessions")
    .update({
      ended_at: endedAt.toISOString(),
      outcome: parsed.data.outcome,
      progress_note: parsed.data.progress_note ?? null,
      elapsed_seconds: elapsedSeconds,
    })
    .eq("user_id", user.id)
    .eq("id", id)
    .is("ended_at", null)
    .select("*")
    .single();
  if (error || !updated) return jsonError(error?.message ?? "Could not end session", 500);

  await logTaskEvent(supabase, {
    userId: user.id,
    taskId: session.task_id,
    eventType: parsed.data.outcome === "completed" ? "small_step_completed" : "session_stopped",
    source: "user",
    before: { session_id: session.id, ended_at: null, outcome: null },
    after: {
      session_id: session.id,
      outcome: parsed.data.outcome,
      progress_note: parsed.data.progress_note ?? null,
      elapsed_seconds: elapsedSeconds,
    },
  });

  // A completed five-minute step is meaningful progress, not automatic
  // completion of the whole task. The task stays in progress until the user
  // explicitly chooses Mark done on Task Detail.
  return json({ session: updated });
}
