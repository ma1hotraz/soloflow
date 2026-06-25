import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const secretKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
const hasCredentials = Boolean(supabaseUrl && publishableKey && secretKey);

test.describe("authenticated SoloFlow core flow", () => {
  test.skip(!hasCredentials, "Supabase E2E credentials are not configured");

  const stamp = Date.now();
  const email = `e2e-${stamp}@example.com`;
  const password = `Aa1!${stamp}secure`;
  let userId = "";

  test.beforeAll(async () => {
    const admin = createClient(supabaseUrl!, secretKey!, { auth: { persistSession: false } });
    const result = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (result.error) throw result.error;
    userId = result.data.user!.id;
  });

  test.afterAll(async () => {
    if (!userId) return;
    const admin = createClient(supabaseUrl!, secretKey!, { auth: { persistSession: false } });
    await admin.auth.admin.deleteUser(userId);
  });

  test("saves a task under four seconds and supports progress without completing the task", async ({ page }) => {
    await page.goto("/sign-in");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/dashboard/);

    const input = page.getByPlaceholder(/I keep avoiding/i);
    await input.fill("I need to draft the client proposal but keep avoiding it");
    const started = Date.now();
    await page.getByRole("button", { name: /Unload/i }).click();
    await expect(page).toHaveURL(/\/tasks\//, { timeout: 4000 });
    await expect(page.getByDisplayValue(/draft the client proposal/i)).toBeVisible({ timeout: 4000 });
    expect(Date.now() - started).toBeLessThan(4000);

    await page.getByRole("button", { name: /Start for 5 minutes|Resume/i }).click();
    await expect(page.getByText("Just five minutes")).toBeVisible();
    await page.getByRole("button", { name: "I made progress" }).click();
    await expect(page.getByRole("button", { name: "Continue" })).toBeVisible();
    await page.getByRole("button", { name: "Made progress" }).click();
    await expect(page).toHaveURL(/\/tasks\//);
    await expect(page.getByRole("button", { name: "Mark task complete" })).toBeVisible();

    await page.getByRole("button", { name: "Mark task complete" }).click();
    await expect(page.getByText("Completed")).toBeVisible();
  });

  test("core navigation is keyboard accessible", async ({ page }) => {
    await page.goto("/sign-in");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.keyboard.press("Tab");
    const focused = await page.evaluate(() => document.activeElement?.tagName);
    expect(["A", "BUTTON", "TEXTAREA", "INPUT"]).toContain(focused);
  });
});
