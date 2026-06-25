import type { NextRequest } from "next/server";
import { updateTaskSchema } from "@/lib/schemas";
import { logTaskEvent } from "@/lib/api/events";
import { recordUserPreference } from "@/lib/api/preferences";
import { isAuthError, json, jsonError, requireUser } from "@/lib/api/http";

type Params = { params: Promise<{ id: string }> };

const DETAIL_FIELDS = new Set([
  "title",
  "category_id",
  "due_at",
  "person_client",
  "task_type",
  "notes",
  "first_action",
]);

function hasValue(value: unknown): boolean {
  return value !== null && value !== undefined && String(value).trim().length > 0;
}

export async function GET(_req: NextRequest, { params }: Params) {
  const { id } = await params;
  const ctx = await requireUser();
  if (isAuthError(ctx)) return ctx.response;
  const { supabase, user } = ctx;

  const [taskResult, eventResult, aiResult, sessionResult] = await Promise.all([
    supabase
      .from("tasks")
      .select("*")
      .eq("user_id", user.id)
      .eq("id", id)
      .is("deleted_at", null)
      .maybeSingle(),
    supabase
      .from("task_events")
      .select("*")
      .eq("user_id", user.id)
      .eq("task_id", id)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("task_ai_runs")
      .select("*")
      .eq("user_id", user.id)
      .eq("task_id", id)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("focus_sessions")
      .select("*")
      .eq("user_id", user.id)
      .eq("task_id", id)
      .order("started_at", { ascending: false })
      .limit(20),
  ]);

  if (taskResult.error) return jsonError(taskResult.error.message, 500);
  if (!taskResult.data) return jsonError("Task not found", 404);
  if (eventResult.error || aiResult.error || sessionResult.error) {
    return jsonError(
      eventResult.error?.message ?? aiResult.error?.message ?? sessionResult.error?.message ?? "Could not load history",
      500,
    );
  }

  return json({
    task: taskResult.data,
    events: eventResult.data ?? [],
    ai_runs: aiResult.data ?? [],
    sessions: sessionResult.data ?? [],
  });
}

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
  const parsed = updateTaskSchema.safeParse(body);
  if (!parsed.success) return jsonError("Validation failed", 422, parsed.error.flatten());

  const { data: before } = await supabase
    .from("tasks")
    .select("*")
    .eq("user_id", user.id)
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!before) return jsonError("Task not found", 404);

  const { resolve_details, ...requested } = parsed.data;
  const update: Record<string, unknown> = { ...requested };

  if (Object.prototype.hasOwnProperty.call(requested, "category_id")) {
    if (requested.category_id) {
      const { data: category } = await supabase
        .from("categories")
        .select("id")
        .eq("user_id", user.id)
        .eq("id", requested.category_id)
        .maybeSingle();
      if (!category) return jsonError("Category not found", 422);
    } else {
      const { data: inbox } = await supabase
        .from("categories")
        .select("id")
        .eq("user_id", user.id)
        .eq("is_inbox", true)
        .maybeSingle();
      update.category_id = inbox?.id ?? before.category_id;
    }
  }

  const reopening =
    before.execution_status === "done" &&
    requested.execution_status !== undefined &&
    requested.execution_status !== "done";
  const completing =
    before.execution_status !== "done" && requested.execution_status === "done";
  if (reopening) update.completed_at = null;
  if (completing) update.completed_at = new Date().toISOString();

  const prospective = { ...before, ...update } as Record<string, unknown>;
  let remaining = [...(before.needs_details_fields ?? [])];
  if (resolve_details) {
    remaining = [];
  } else {
    remaining = remaining.filter((field) => !hasValue(prospective[field]));
  }
  if (before.organization_state === "needs_details" || resolve_details) {
    update.needs_details_fields = remaining;
    update.organization_state = remaining.length === 0 ? "organized" : "needs_details";
  }

  const { data: after, error } = await supabase
    .from("tasks")
    .update(update)
    .eq("user_id", user.id)
    .eq("id", id)
    .select("*")
    .single();
  if (error || !after) return jsonError(error?.message ?? "Update failed", 500);

  const eventType = reopening
    ? "task_reopened"
    : completing
      ? "task_completed"
      : resolve_details
        ? "details_resolved"
        : "task_edited";
  await logTaskEvent(supabase, {
    userId: user.id,
    taskId: id,
    eventType,
    source: "user",
    before,
    after,
  });

  for (const [field, nextValue] of Object.entries(requested)) {
    if (!DETAIL_FIELDS.has(field)) continue;
    const previousValue = (before as Record<string, unknown>)[field];
    if (JSON.stringify(previousValue) === JSON.stringify(nextValue)) continue;
    await recordUserPreference(supabase, {
      task: before,
      field,
      value: (after as Record<string, unknown>)[field],
      previousValue,
      patternType: field === "first_action" ? "first_action_edit" : "field_correction",
    });
  }

  return json({ task: after });
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const { id } = await params;
  const ctx = await requireUser();
  if (isAuthError(ctx)) return ctx.response;
  const { supabase, user } = ctx;

  const { data: before } = await supabase
    .from("tasks")
    .select("*")
    .eq("user_id", user.id)
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!before) return jsonError("Task not found", 404);

  const deletedAt = new Date().toISOString();
  const { error } = await supabase
    .from("tasks")
    .update({ deleted_at: deletedAt })
    .eq("user_id", user.id)
    .eq("id", id);
  if (error) return jsonError(error.message, 500);

  await logTaskEvent(supabase, {
    userId: user.id,
    taskId: id,
    eventType: "task_deleted",
    source: "user",
    before,
    after: { ...before, deleted_at: deletedAt },
  });
  return json({ ok: true });
}
