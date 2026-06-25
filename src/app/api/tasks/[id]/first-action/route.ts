import type { NextRequest } from "next/server";
import { z } from "zod";
import { logTaskEvent } from "@/lib/api/events";
import { recordUserPreference } from "@/lib/api/preferences";
import { isAuthError, json, jsonError, requireUser } from "@/lib/api/http";

type Params = { params: Promise<{ id: string }> };

const bodySchema = z
  .object({
    state: z.enum(["accepted", "edited", "skipped"]),
    first_action: z.string().trim().min(1).max(500).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.state === "edited" && !value.first_action) {
      ctx.addIssue({ code: "custom", message: "An edited first action is required" });
    }
  });

export async function POST(req: NextRequest, { params }: Params) {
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
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return jsonError("Validation failed", 422, parsed.error.flatten());

  const { data: before } = await supabase
    .from("tasks")
    .select("*")
    .eq("user_id", user.id)
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!before) return jsonError("Task not found", 404);

  const update: Record<string, unknown> = { first_action_state: parsed.data.state };
  if (parsed.data.state === "edited") {
    update.first_action = parsed.data.first_action;
    update.first_action_shown_at = before.first_action_shown_at ?? new Date().toISOString();
  }

  const { data: after, error } = await supabase
    .from("tasks")
    .update(update)
    .eq("user_id", user.id)
    .eq("id", id)
    .select("*")
    .single();
  if (error || !after) return jsonError(error?.message ?? "Could not update first action", 500);

  await logTaskEvent(supabase, {
    userId: user.id,
    taskId: id,
    eventType: "first_action_updated",
    source: "user",
    before: {
      first_action: before.first_action,
      first_action_state: before.first_action_state,
    },
    after: {
      first_action: after.first_action,
      first_action_state: after.first_action_state,
    },
  });

  if ((parsed.data.state === "edited" || parsed.data.state === "accepted") && after.first_action) {
    await recordUserPreference(supabase, {
      task: before,
      field: "first_action",
      value: after.first_action,
      previousValue: before.first_action,
      patternType: parsed.data.state === "edited" ? "first_action_edit" : "approved_ai_change",
    });
  }

  return json({ task: after });
}
