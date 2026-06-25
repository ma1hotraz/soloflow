import type { NextRequest } from "next/server";
import { createCategorySchema } from "@/lib/schemas";
import { isAuthError, json, jsonError, requireUser } from "@/lib/api/http";

export async function GET() {
  const ctx = await requireUser();
  if (isAuthError(ctx)) return ctx.response;
  const { supabase, user } = ctx;

  const { data, error } = await supabase
    .from("categories")
    .select("*")
    .eq("user_id", user.id)
    .order("is_inbox", { ascending: false })
    .order("name", { ascending: true });

  if (error) return jsonError(error.message, 500);
  return json({ categories: data });
}

export async function POST(req: NextRequest) {
  const ctx = await requireUser();
  if (isAuthError(ctx)) return ctx.response;
  const { supabase, user } = ctx;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError("Invalid JSON body");
  }
  const parsed = createCategorySchema.safeParse(body);
  if (!parsed.success) {
    return jsonError("Validation failed", 422, parsed.error.flatten());
  }

  const { data, error } = await supabase
    .from("categories")
    .insert({ user_id: user.id, name: parsed.data.name, is_inbox: false })
    .select("*")
    .single();

  if (error) return jsonError(error.message, 500);
  return json({ category: data }, 201);
}
