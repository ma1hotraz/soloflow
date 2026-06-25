import type { SupabaseClient } from "@supabase/supabase-js";
import type { Task, UserTaskPreference } from "@/lib/types";

const STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "before", "but", "by", "do",
  "for", "from", "get", "have", "i", "in", "is", "it", "me", "my", "of",
  "on", "or", "please", "the", "this", "to", "with", "work", "need", "needs",
]);

/** Stable, non-identifying-enough signature used only inside the same user's account. */
export function taskPatternKey(rawInput: string, field: string): string {
  const tokens = rawInput
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length > 2 && !STOP_WORDS.has(token));
  const unique = [...new Set(tokens)].slice(0, 8).sort();
  return `${field}:${unique.join("-") || "general"}`;
}

export async function recordUserPreference(
  supabase: SupabaseClient,
  params: {
    task: Pick<Task, "raw_input">;
    field: string;
    value: unknown;
    previousValue?: unknown;
    patternType?: "field_correction" | "first_action_edit" | "approved_ai_change";
  },
): Promise<void> {
  const patternKey = taskPatternKey(params.task.raw_input, params.field);
  const { error } = await supabase.rpc("upsert_user_task_preference", {
    p_pattern_type: params.patternType ?? "field_correction",
    p_pattern_key: patternKey,
    p_pattern_value: {
      field: params.field,
      value: params.value,
      previous_value: params.previousValue ?? null,
    },
  });
  if (error) {
    // Personalization is best-effort and must never break task management.
    console.warn("Could not store user preference", error.message);
  }
}

export async function loadUserPreferences(
  supabase: SupabaseClient,
  userId: string,
): Promise<UserTaskPreference[]> {
  const { data, error } = await supabase
    .from("user_task_preferences")
    .select("*")
    .eq("user_id", userId)
    .order("weight", { ascending: false })
    .order("updated_at", { ascending: false })
    .limit(20);
  if (error) return [];
  return (data ?? []) as UserTaskPreference[];
}
