import { organizeTask } from "@/lib/ai/organize";
import { outputNeedsDetails, safeAiOutput } from "@/lib/ai/safety";
import { logTaskEvent } from "@/lib/api/events";
import { loadUserPreferences } from "@/lib/api/preferences";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Organizes a freshly persisted task after the response has been sent.
 * It is idempotent and never overwrites a task the user edited while AI ran.
 */
export async function organizeInitialTask(
  supabase: SupabaseClient,
  userId: string,
  taskId: string,
): Promise<void> {
  const fs = require("fs");
  const path = require("path");
  const logFile = path.join(process.cwd(), "debug.log");

  try {
    fs.appendFileSync(logFile, `Starting organizeInitialTask for taskId: ${taskId}\n`);

    const { data: task, error: taskError } = await supabase
      .from("tasks")
      .select("*")
      .eq("user_id", userId)
      .eq("id", taskId)
      .is("deleted_at", null)
      .maybeSingle();

    if (taskError) {
      fs.appendFileSync(logFile, `Database error fetching task: ${taskError.message}\n`);
      return;
    }

    if (!task) {
      fs.appendFileSync(logFile, `Task not found for taskId: ${taskId}\n`);
      return;
    }

    if (task.organization_state !== "unsorted") {
      fs.appendFileSync(logFile, `Task already organized or state not unsorted: ${task.organization_state}\n`);
      return;
    }

    // Prevent duplicate work when a deployment retries an after() callback.
    const { count: existingRuns } = await supabase
      .from("task_ai_runs")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("task_id", taskId);
    if ((existingRuns ?? 0) > 0) {
      fs.appendFileSync(logFile, `Existing run found, skipping\n`);
      return;
    }

    fs.appendFileSync(logFile, `Fetching profile and preferences...\n`);
    const [{ data: categories }, { data: profile }, preferences] =
      await Promise.all([
        supabase.from("categories").select("id, name").eq("user_id", userId),
        supabase.from("profiles").select("timezone").eq("id", userId).maybeSingle(),
        loadUserPreferences(supabase, userId),
      ]);

    fs.appendFileSync(logFile, `Calling organizeTask...\n`);
    const result = await organizeTask({
      rawInput: task.raw_input,
      timezone: profile?.timezone ?? "UTC",
      categories: (categories ?? []).map((category) => ({
        id: category.id,
        name: category.name,
      })),
      preferences,
    });
    fs.appendFileSync(logFile, `organizeTask outcome: ${result.outcome}, error: ${result.errorCode}\n`);

    const output = result.output ? safeAiOutput(result.output) : null;

    const { data: run, error: runError } = await supabase
      .from("task_ai_runs")
      .insert({
        task_id: taskId,
        user_id: userId,
        input_snapshot: task.raw_input,
        output_json: result.output,
        confidence: output?.confidence ?? null,
        first_action_confidence: output?.first_action_confidence ?? null,
        first_action_shown: Boolean(output?.first_action),
        latency_ms: result.latencyMs,
        outcome: result.outcome,
        model: result.model,
        error_code: result.errorCode,
        retry_of_run_id: null,
      })
      .select("id")
      .single();

    if (runError) {
      fs.appendFileSync(logFile, `Could not record initial AI run: ${runError.message}\n`);
      return;
    }

    fs.appendFileSync(logFile, `AI run recorded successfully, id: ${run?.id}\n`);


  if (!output) {
    await logTaskEvent(supabase, {
      userId,
      taskId,
      eventType: "ai_fallback",
      source: "system",
      after: {
        outcome: result.outcome,
        error_code: result.errorCode,
        run_id: run?.id,
        first_action_shown: false,
      },
    });
    return;
  }

  // Re-check immediately before applying. Explicit user input always wins.
  const [{ data: freshTask }, { count: userEditCount }] = await Promise.all([
    supabase
      .from("tasks")
      .select("*")
      .eq("user_id", userId)
      .eq("id", taskId)
      .is("deleted_at", null)
      .maybeSingle(),
    supabase
      .from("task_events")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("task_id", taskId)
      .in("event_type", ["task_edited", "first_action_updated"]),
  ]);

  if (
    !freshTask ||
    freshTask.organization_state !== "unsorted" ||
    (userEditCount ?? 0) > 0
  ) {
    await logTaskEvent(supabase, {
      userId,
      taskId,
      eventType: "ai_reprocess_proposed",
      source: "ai",
      after: { run_id: run?.id, proposal: output },
    });
    return;
  }

  const needsDetails = outputNeedsDetails(output);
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
    category_id: output.category_id ?? freshTask.category_id,
    ai_confidence: output.confidence,
    needs_details_fields: output.needs_details_fields,
    organization_state: needsDetails ? "needs_details" : "organized",
  };

  const { data: updated, error: updateError } = await supabase
    .from("tasks")
    .update(update)
    .eq("user_id", userId)
    .eq("id", taskId)
    .eq("organization_state", "unsorted")
    .select("*")
    .maybeSingle();

  if (updateError || !updated) {
    fs.appendFileSync(logFile, `Update error or task not updated: ${updateError?.message}\n`);
    return;
  }

  await logTaskEvent(supabase, {
    userId,
    taskId,
    eventType: "ai_organized",
    source: "ai",
    before: freshTask,
    after: updated,
  });

  fs.appendFileSync(logFile, `Task organized successfully!\n`);
  } catch (err: any) {
    fs.appendFileSync(logFile, `Error in organizeInitialTask: ${err.message || err}\n`);
  }
}

