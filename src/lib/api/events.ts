import type { SupabaseClient } from "@supabase/supabase-js";
import type { EventSource } from "@/lib/types";

/**
 * Appends a row to the append-only task_events log. Never throws — event
 * logging must never break the user-facing path.
 */
export async function logTaskEvent(
  supabase: SupabaseClient,
  params: {
    userId: string;
    taskId: string;
    eventType: string;
    source: EventSource;
    before?: unknown;
    after?: unknown;
  },
): Promise<void> {
  try {
    const { error } = await supabase.from("task_events").insert({
      user_id: params.userId,
      task_id: params.taskId,
      event_type: params.eventType,
      source: params.source,
      before_json: params.before ?? null,
      after_json: params.after ?? null,
    });
    if (error) console.warn("Could not append task event", error.message);
  } catch (error) {
    console.warn(
      "Could not append task event",
      error instanceof Error ? error.message : "unknown error",
    );
  }
}
