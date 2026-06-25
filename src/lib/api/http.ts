import { NextResponse } from "next/server";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type AuthedContext = {
  supabase: SupabaseClient;
  user: User;
};

/** Resolves the signed-in user, or returns a 401 response. */
export async function requireUser(): Promise<
  AuthedContext | { response: NextResponse }
> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { response: jsonError("Not authenticated", 401) };
  }
  return { supabase, user };
}

export function json<T>(data: T, status = 200): NextResponse {
  return NextResponse.json(data, { status });
}

export function jsonError(message: string, status = 400, extra?: unknown) {
  return NextResponse.json({ error: message, details: extra }, { status });
}

/** Type guard for the requireUser result. */
export function isAuthError(
  ctx: AuthedContext | { response: NextResponse },
): ctx is { response: NextResponse } {
  return "response" in ctx;
}
