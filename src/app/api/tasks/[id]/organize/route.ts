import type { NextRequest } from "next/server";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { organizeTask } from "@/lib/ai/organize";
import { logTaskEvent } from "@/lib/api/events";
import { loadUserPreferences, recordUserPreference } from "@/lib/api/preferences";
import { aiOutputSchema, type AiOutput } from "@/lib/schemas";
import { outputNeedsDetails, safeAiOutput } from "@/lib/ai/safety";
import { isAuthError, json, jsonError, requireUser } from "@/lib/api/http";

type Params = { params: Promise<{ id: string }> };

const requestSchema = z.object({
  apply: z.boolean().optional(),
  accept_run_id: z.string().uuid().optional(),
});

async function applyOutput(params: {
  supabase: SupabaseClient;
  userId: string;
  task: Record<string, any>;
  output: AiOutput;
  eventType: string;
}) {
  const { supabase, userId, task, eventType } = params;
  const output = safeAiOutput(params.output);
  const needsDetails = outputNeedsDetails(output);

  const categoryId = output.category_id ?? task.category_id;
  const update = {
    title: output.title,
    due_at: output.due_at,
    person_client: output.person_client,
    task_type: output.task_type,
    notes: output.notes,
    first_action: output.first_action,
    first_action_state: output.first_action ? "suggested" : null,
    first_action_shown_at: output.first_action ? new Date().toISOString() : null,
    starter_minutes: 5,
    category_id: categoryId,
    ai_confidence: output.confidence,
    needs_details_fields: output.needs_details_fields,
    organization_state: needsDetails ? "needs_details" : "organized",
  };

  const { data: updated, error } = await supabase
    .from("tasks")
    .update(update)
    .eq("user_id", userId)
    .eq("id", task.id)
    .select("*")
    .single();
  if (error || !updated) throw new Error(error?.message ?? "Update failed");

  await logTaskEvent(supabase, {
    userId,
    taskId: task.id,
    eventType,
    source: "ai",
    before: task,
    after: updated,
  });
  return updated;
}

export async function POST(req: NextRequest, { params }: Params) {
  const { id } = await params;
  const ctx = await requireUser();
  if (isAuthError(ctx)) return ctx.response;
  const { supabase, user } = ctx;

  let body: z.infer<typeof requestSchema> = {};
  try {
    const text = await req.text();
    if (text) {
      const parsed = requestSchema.safeParse(JSON.parse(text));
      if (!parsed.success) return jsonError("Validation failed", 422, parsed.error.flatten());
      body = parsed.data;
    }
  } catch {
    return jsonError("Invalid JSON body");
  }

  const { data: task } = await supabase
    .from("tasks")
    .select("*")
    .eq("user_id", user.id)
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!task) return jsonError("Task not found", 404);

  // Accept a previously generated proposal. User approval is explicit and
  // recorded before any user-approved content is replaced.
  if (body.accept_run_id) {
    const { data: run } = await supabase
      .from("task_ai_runs")
      .select("*")
      .eq("user_id", user.id)
      .eq("task_id", id)
      .eq("id", body.accept_run_id)
      .eq("outcome", "success")
      .maybeSingle();
    if (!run?.output_json) return jsonError("Proposal not found", 404);

    const parsed = aiOutputSchema.safeParse(run.output_json);
    if (!parsed.success) return jsonError("Proposal is invalid", 409);

    try {
      const updated = await applyOutput({
        supabase,
        userId: user.id,
        task,
        output: parsed.data,
        eventType: "ai_reprocess_accepted",
      });

      const fields = ["title", "category_id", "due_at", "person_client", "task_type", "notes", "first_action"];
      for (const field of fields) {
        const nextValue = (updated as Record<string, unknown>)[field];
        const previousValue = (task as Record<string, unknown>)[field];
        if (JSON.stringify(nextValue) !== JSON.stringify(previousValue)) {
          await recordUserPreference(supabase, {
            task,
            field,
            value: nextValue,
            previousValue,
            patternType: "approved_ai_change",
          });
        }
      }
      return json({ task: updated, ai: { outcome: "success", run_id: run.id } });
    } catch (error) {
      return jsonError(error instanceof Error ? error.message : "Could not apply proposal", 500);
    }
  }

  const [{ data: categories }, profile, previousRun, preferences, userEdits] = await Promise.all([
    supabase.from("categories").select("id, name").eq("user_id", user.id),
    supabase.from("profiles").select("timezone").eq("id", user.id).maybeSingle(),
    supabase
      .from("task_ai_runs")
      .select("id")
      .eq("user_id", user.id)
      .eq("task_id", task.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    loadUserPreferences(supabase, user.id),
    supabase
      .from("task_events")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("task_id", task.id)
      .in("event_type", ["task_edited", "first_action_updated"]),
  ]);

  const result = await organizeTask({
    rawInput: task.raw_input,
    timezone: profile.data?.timezone ?? "UTC",
    categories: (categories ?? []).map((category) => ({ id: category.id, name: category.name })),
    preferences,
  });

  const { data: run, error: runError } = await supabase
    .from("task_ai_runs")
    .insert({
      task_id: task.id,
      user_id: user.id,
      input_snapshot: task.raw_input,
      output_json: result.output ?? null,
      confidence: result.output?.confidence ?? null,
      first_action_confidence: result.output?.first_action_confidence ?? null,
      first_action_shown: Boolean(result.output && safeAiOutput(result.output).first_action),
      latency_ms: result.latencyMs,
      outcome: result.outcome,
      model: result.model,
      error_code: result.errorCode,
      retry_of_run_id: previousRun.data?.id ?? null,
    })
    .select("id")
    .single();
  if (runError) return jsonError(`Could not record AI run: ${runError.message}`, 500);

  if (!result.output) {
    await logTaskEvent(supabase, {
      userId: user.id,
      taskId: task.id,
      eventType: "ai_fallback",
      source: "system",
      after: { outcome: result.outcome, error_code: result.errorCode, run_id: run?.id },
    });
    return json({ task, ai: { outcome: result.outcome, run_id: run?.id } });
  }

  const output = safeAiOutput(result.output);
  const isInitialUntouchedRun =
    !previousRun.data &&
    (userEdits.count ?? 0) === 0 &&
    task.organization_state === "unsorted";
  const shouldApply = (body.apply ?? true) && isInitialUntouchedRun;

  if (!shouldApply) {
    await logTaskEvent(supabase, {
      userId: user.id,
      taskId: task.id,
      eventType: "ai_reprocess_proposed",
      source: "ai",
      after: { outcome: result.outcome, run_id: run?.id, proposal: output },
    });
    return json({
      task,
      proposal: output,
      proposal_run_id: run?.id,
      ai: { outcome: result.outcome, run_id: run?.id },
    });
  }

  try {
    const updated = await applyOutput({
      supabase,
      userId: user.id,
      task,
      output,
      eventType: "ai_organized",
    });
    return json({ task: updated, ai: { outcome: result.outcome, run_id: run?.id } });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Update failed", 500);
  }
}
