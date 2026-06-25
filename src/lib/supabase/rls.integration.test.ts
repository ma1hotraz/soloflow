import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const secretKey =
  process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
const hasEnv = Boolean(url && publishableKey && secretKey);
const suite = hasEnv ? describe : describe.skip;

suite("Supabase RLS, integrity, and deletion", () => {
  let admin: SupabaseClient;
  let clientA: SupabaseClient;
  let clientB: SupabaseClient;
  let userA: User;
  let userB: User;
  const stamp = Date.now();
  const passwordA = `Aa1!${stamp}aaaa`;
  const passwordB = `Bb1!${stamp}bbbb`;

  beforeAll(async () => {
    admin = createClient(url!, secretKey!, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const createdA = await admin.auth.admin.createUser({
      email: `rls-a-${stamp}@example.com`,
      password: passwordA,
      email_confirm: true,
    });
    const createdB = await admin.auth.admin.createUser({
      email: `rls-b-${stamp}@example.com`,
      password: passwordB,
      email_confirm: true,
    });
    expect(createdA.error).toBeNull();
    expect(createdB.error).toBeNull();
    userA = createdA.data.user!;
    userB = createdB.data.user!;

    clientA = createClient(url!, publishableKey!, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    clientB = createClient(url!, publishableKey!, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    expect(
      (await clientA.auth.signInWithPassword({ email: userA.email!, password: passwordA }))
        .error,
    ).toBeNull();
    expect(
      (await clientB.auth.signInWithPassword({ email: userB.email!, password: passwordB }))
        .error,
    ).toBeNull();
  });

  afterAll(async () => {
    if (userA) await admin.auth.admin.deleteUser(userA.id);
    if (userB) await admin.auth.admin.deleteUser(userB.id);
  });

  it("bootstraps a private profile and protected Inbox with consent off", async () => {
    const profile = await clientA
      .from("profiles")
      .select("shared_model_consent")
      .eq("id", userA.id)
      .single();
    expect(profile.error).toBeNull();
    expect(profile.data?.shared_model_consent).toBe(false);

    const inbox = await clientA
      .from("categories")
      .select("id, is_inbox")
      .eq("is_inbox", true)
      .single();
    expect(inbox.error).toBeNull();

    await clientA
      .from("categories")
      .update({ is_inbox: false })
      .eq("id", inbox.data!.id);
    const unchanged = await clientA
      .from("categories")
      .select("is_inbox")
      .eq("id", inbox.data!.id)
      .single();
    expect(unchanged.data?.is_inbox).toBe(true);

    await clientA.from("categories").delete().eq("id", inbox.data!.id);
    const stillThere = await clientA
      .from("categories")
      .select("id")
      .eq("id", inbox.data!.id)
      .single();
    expect(stillThere.data?.id).toBe(inbox.data!.id);
  });

  it("isolates rows and rejects cross-user relationships", async () => {
    const taskA = await clientA
      .from("tasks")
      .insert({ user_id: userA.id, raw_input: "A private task", title: "A private task" })
      .select("id")
      .single();
    expect(taskA.error).toBeNull();

    const categoryB = await clientB
      .from("categories")
      .insert({ user_id: userB.id, name: "Private B", is_inbox: false })
      .select("id")
      .single();
    expect(categoryB.error).toBeNull();

    expect(
      (await clientB.from("tasks").select("id").eq("id", taskA.data!.id)).data,
    ).toHaveLength(0);

    const hijackCategory = await clientA
      .from("tasks")
      .update({ category_id: categoryB.data!.id })
      .eq("id", taskA.data!.id);
    expect(hijackCategory.error).not.toBeNull();

    const hijackSession = await clientB.from("focus_sessions").insert({
      user_id: userB.id,
      task_id: taskA.data!.id,
      planned_minutes: 5,
    });
    expect(hijackSession.error).not.toBeNull();
  });

  it("moves active tasks to Inbox when a custom category is deleted", async () => {
    const inbox = await clientA
      .from("categories")
      .select("id")
      .eq("is_inbox", true)
      .single();
    const custom = await clientA
      .from("categories")
      .insert({ user_id: userA.id, name: "Temporary", is_inbox: false })
      .select("id")
      .single();
    const task = await clientA
      .from("tasks")
      .insert({
        user_id: userA.id,
        raw_input: "Move me",
        title: "Move me",
        category_id: custom.data!.id,
      })
      .select("id")
      .single();
    expect(
      (await clientA.from("categories").delete().eq("id", custom.data!.id)).error,
    ).toBeNull();
    const moved = await clientA
      .from("tasks")
      .select("category_id")
      .eq("id", task.data!.id)
      .single();
    expect(moved.data?.category_id).toBe(inbox.data!.id);
  });

  it("keeps preference signals user-scoped and increments approved patterns", async () => {
    const first = await clientA.rpc("upsert_user_task_preference", {
      p_pattern_type: "field_correction",
      p_pattern_key: "category_id:proposal",
      p_pattern_value: { field: "category_id", value: "client-work" },
    });
    expect(first.error).toBeNull();
    const second = await clientA.rpc("upsert_user_task_preference", {
      p_pattern_type: "field_correction",
      p_pattern_key: "category_id:proposal",
      p_pattern_value: { field: "category_id", value: "client-work" },
    });
    expect(second.error).toBeNull();

    const own = await clientA
      .from("user_task_preferences")
      .select("weight")
      .eq("pattern_key", "category_id:proposal")
      .single();
    expect(own.data?.weight).toBe(2);
    const hidden = await clientB
      .from("user_task_preferences")
      .select("id")
      .eq("pattern_key", "category_id:proposal");
    expect(hidden.data).toHaveLength(0);
  });

  it("cascades every user-owned table when the auth account is deleted", async () => {
    const password = `Cc1!${stamp}cccc`;
    const temp = await admin.auth.admin.createUser({
      email: `delete-${stamp}@example.com`,
      password,
      email_confirm: true,
    });
    expect(temp.error).toBeNull();
    const tempId = temp.data.user!.id;
    const tempClient = createClient(url!, publishableKey!, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    await tempClient.auth.signInWithPassword({
      email: temp.data.user!.email!,
      password,
    });

    const task = await tempClient
      .from("tasks")
      .insert({ user_id: tempId, raw_input: "Delete me", title: "Delete me" })
      .select("id")
      .single();
    expect(task.error).toBeNull();
    const taskId = task.data!.id;

    expect(
      (
        await tempClient.from("task_ai_runs").insert({
          user_id: tempId,
          task_id: taskId,
          input_snapshot: "Delete me",
          latency_ms: 1,
          outcome: "fallback",
        })
      ).error,
    ).toBeNull();
    expect(
      (
        await tempClient.from("task_events").insert({
          user_id: tempId,
          task_id: taskId,
          event_type: "task_created",
          source: "user",
        })
      ).error,
    ).toBeNull();
    expect(
      (
        await tempClient.from("focus_sessions").insert({
          user_id: tempId,
          task_id: taskId,
          planned_minutes: 5,
        })
      ).error,
    ).toBeNull();
    expect(
      (
        await tempClient.from("milestones").insert({
          user_id: tempId,
          key: "custom_deletion_test",
        })
      ).error,
    ).toBeNull();
    expect(
      (
        await tempClient.from("user_task_preferences").insert({
          user_id: tempId,
          pattern_type: "field_correction",
          pattern_key: "title:delete",
          pattern_value: { value: "Delete me" },
        })
      ).error,
    ).toBeNull();

    expect((await admin.auth.admin.deleteUser(tempId)).error).toBeNull();
    for (const [table, column] of [
      ["profiles", "id"],
      ["categories", "user_id"],
      ["tasks", "user_id"],
      ["task_ai_runs", "user_id"],
      ["task_events", "user_id"],
      ["focus_sessions", "user_id"],
      ["milestones", "user_id"],
      ["user_task_preferences", "user_id"],
    ] as const) {
      const remaining = await admin
        .from(table)
        .select("*", { count: "exact", head: true })
        .eq(column, tempId);
      expect(remaining.count, table).toBe(0);
    }
  });
});
