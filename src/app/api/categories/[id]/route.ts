import type { NextRequest } from "next/server";
import { renameCategorySchema } from "@/lib/schemas";
import { isAuthError, json, jsonError, requireUser } from "@/lib/api/http";

type Params = { params: Promise<{ id: string }> };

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
  const parsed = renameCategorySchema.safeParse(body);
  if (!parsed.success) {
    return jsonError("Validation failed", 422, parsed.error.flatten());
  }

  const { data: existing } = await supabase
    .from("categories")
    .select("*")
    .eq("user_id", user.id)
    .eq("id", id)
    .maybeSingle();
  if (!existing) return jsonError("Category not found", 404);
  if (existing.is_inbox) return jsonError("The Inbox cannot be renamed", 400);

  const { data, error } = await supabase
    .from("categories")
    .update({ name: parsed.data.name })
    .eq("user_id", user.id)
    .eq("id", id)
    .select("*")
    .single();

  if (error) return jsonError(error.message, 500);
  return json({ category: data });
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const { id } = await params;
  const ctx = await requireUser();
  if (isAuthError(ctx)) return ctx.response;
  const { supabase, user } = ctx;

  const { data: existing } = await supabase
    .from("categories")
    .select("*")
    .eq("user_id", user.id)
    .eq("id", id)
    .maybeSingle();
  if (!existing) return jsonError("Category not found", 404);
  if (existing.is_inbox) return jsonError("The Inbox cannot be deleted", 400);

  // The DB trigger reassigns this category's tasks to Inbox before delete.
  const { error } = await supabase
    .from("categories")
    .delete()
    .eq("user_id", user.id)
    .eq("id", id);

  if (error) return jsonError(error.message, 500);
  return json({ ok: true });
}
