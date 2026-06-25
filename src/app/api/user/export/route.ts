import { isAuthError, json, jsonError, requireUser } from "@/lib/api/http";

/** Full data export (spec — Data/Privacy). Returns every row owned by the user. */
export async function GET() {
  const ctx = await requireUser();
  if (isAuthError(ctx)) return ctx.response;
  const { supabase, user } = ctx;

  const tables = [
    "profiles",
    "categories",
    "tasks",
    "task_ai_runs",
    "task_events",
    "focus_sessions",
    "milestones",
    "user_task_preferences",
  ] as const;

  const result: Record<string, unknown> = {
    exported_at: new Date().toISOString(),
    user: { id: user.id, email: user.email },
  };

  for (const table of tables) {
    const column = table === "profiles" ? "id" : "user_id";
    const { data, error } = await supabase
      .from(table)
      .select("*")
      .eq(column, user.id);
    if (error) return jsonError(`Export failed at ${table}: ${error.message}`, 500);
    result[table] = data ?? [];
  }

  return new Response(JSON.stringify(result, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="soloflow-export-${Date.now()}.json"`,
    },
  });
}
