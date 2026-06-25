import { after, type NextRequest } from "next/server";
import { createTaskSchema } from "@/lib/schemas";
import { logTaskEvent } from "@/lib/api/events";
import { organizeInitialTask } from "@/lib/api/initial-organization";
import { isAuthError, json, jsonError, requireUser } from "@/lib/api/http";
import { nextDayStartInTimeZone, startOfDayInTimeZone } from "@/lib/time";

export async function GET(req: NextRequest) {
  const ctx = await requireUser();
  if (isAuthError(ctx)) return ctx.response;
  const { supabase, user } = ctx;

  const { data: profile } = await supabase
    .from("profiles")
    .select("timezone")
    .eq("id", user.id)
    .maybeSingle();
  const timezone = profile?.timezone ?? "UTC";

  const url = new URL(req.url);
  const status = url.searchParams.get("status");
  const organization = url.searchParams.get("organization");
  const categoryId = url.searchParams.get("category_id");
  const personClient = url.searchParams.get("person_client");
  const search = url.searchParams.get("search");
  const deadline = url.searchParams.get("deadline");

  let query = supabase
    .from("tasks")
    .select("*")
    .eq("user_id", user.id)
    .is("deleted_at", null)
    .order("created_at", { ascending: false });

  if (status) query = query.eq("execution_status", status);
  if (organization) query = query.eq("organization_state", organization);
  if (categoryId) query = query.eq("category_id", categoryId);
  if (personClient) query = query.ilike("person_client", `%${personClient}%`);
  if (search) {
    const safeSearch = search.replace(/[,%()]/g, " ").trim();
    if (safeSearch) {
      query = query.or(
        `title.ilike.%${safeSearch}%,raw_input.ilike.%${safeSearch}%,notes.ilike.%${safeSearch}%`,
      );
    }
  }
  if (deadline === "none") query = query.is("due_at", null);
  if (deadline === "scheduled") query = query.not("due_at", "is", null);
  if (deadline === "today") {
    query = query
      .gte("due_at", startOfDayInTimeZone(timezone))
      .lt("due_at", nextDayStartInTimeZone(timezone));
  }

  const { data, error } = await query;
  if (error) return jsonError(error.message, 500);
  return json({ tasks: data, timezone });
}

export async function POST(req: NextRequest) {
  const started = Date.now();
  const ctx = await requireUser();
  if (isAuthError(ctx)) return ctx.response;
  const { supabase, user } = ctx;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError("Invalid JSON body");
  }

  const parsed = createTaskSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError("Validation failed", 422, parsed.error.flatten());
  }
  const { raw_input } = parsed.data;

  // Persist the task BEFORE any AI work so creation never blocks (4s TTS).
  const { data: inbox } = await supabase
    .from("categories")
    .select("id")
    .eq("user_id", user.id)
    .eq("is_inbox", true)
    .maybeSingle();

  // The fallback title preserves the exact submitted sentence. Structured AI may
  // later propose a cleaner title, but the original input always remains intact.
  const title = raw_input;

  const { data: task, error } = await supabase
    .from("tasks")
    .insert({
      user_id: user.id,
      raw_input,
      title,
      category_id: inbox?.id ?? null,
      organization_state: "unsorted",
      execution_status: "to_do",
    })
    .select("*")
    .single();

  if (error || !task) return jsonError(error?.message ?? "Could not save task", 500);

  const timeToStartMs = Date.now() - started;
  after(async () => {
    await Promise.allSettled([
      logTaskEvent(supabase, {
        userId: user.id,
        taskId: task.id,
        eventType: "task_created",
        source: "user",
        after: {
          raw_input,
          title,
          ai_outcome: "pending",
          model: null,
          first_action_shown: false,
          latency_ms: timeToStartMs,
          time_to_start_ms: timeToStartMs,
        },
      }),
      organizeInitialTask(supabase, user.id, task.id),
    ]);
  });

  // AI organization and history are post-response work. The fallback task and
  // Start for 5 Minutes path are already usable at this point.
  return json({ task }, 201);
}
