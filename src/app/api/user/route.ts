import type { NextRequest } from "next/server";
import { updateProfileSchema } from "@/lib/schemas";
import { isAuthError, json, jsonError, requireUser } from "@/lib/api/http";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  const ctx = await requireUser();
  if (isAuthError(ctx)) return ctx.response;
  const { supabase, user } = ctx;

  let { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  // Self-heal if the bootstrap trigger hasn't created a profile yet.
  if (!profile) {
    const { data } = await supabase
      .from("profiles")
      .insert({ id: user.id, timezone: "UTC" })
      .select("*")
      .single();
    profile = data;
  }

  return json({ profile, email: user.email });
}

export async function PATCH(req: NextRequest) {
  const ctx = await requireUser();
  if (isAuthError(ctx)) return ctx.response;
  const { supabase, user } = ctx;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError("Invalid JSON body");
  }
  const parsed = updateProfileSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError("Validation failed", 422, parsed.error.flatten());
  }
  if (parsed.data.timezone) {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: parsed.data.timezone }).format();
    } catch {
      return jsonError("Timezone must be a valid IANA timezone", 422);
    }
  }

  const { data, error } = await supabase
    .from("profiles")
    .update(parsed.data)
    .eq("id", user.id)
    .select("*")
    .single();

  if (error) return jsonError(error.message, 500);
  return json({ profile: data });
}

/** Permanently deletes the account and all data (cascade via FK on auth.users). */
export async function DELETE() {
  const ctx = await requireUser();
  if (isAuthError(ctx)) return ctx.response;
  const { user } = ctx;

  try {
    const admin = createSupabaseAdminClient();
    const { error } = await admin.auth.admin.deleteUser(user.id);
    if (error) return jsonError(error.message, 500);
    return json({ ok: true });
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "Account deletion is not configured",
      500,
    );
  }
}
