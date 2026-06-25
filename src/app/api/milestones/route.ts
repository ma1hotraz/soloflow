import { isAuthError, json, jsonError, requireUser } from "@/lib/api/http";

export async function GET() {
  const ctx = await requireUser();
  if (isAuthError(ctx)) return ctx.response;
  const { supabase, user } = ctx;

  const { data, error } = await supabase
    .from("milestones")
    .select("*")
    .eq("user_id", user.id)
    .order("unlocked_at", { ascending: false });

  if (error) return jsonError(error.message, 500);
  return json({ milestones: data });
}
