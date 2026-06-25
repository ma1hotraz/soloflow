import { test, expect } from "@playwright/test";

// Smoke coverage for unauthenticated routing. Requires Supabase env vars set
// (the middleware needs them to refresh sessions).

const hasPublicSupabase = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
    (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
);

test.skip(!hasPublicSupabase, "Supabase public credentials are not configured");

test("unauthenticated visit to a protected route redirects to sign-in", async ({
  page,
}) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/sign-in/);
});

test("sign-in page renders its form", async ({ page }) => {
  await page.goto("/sign-in");
  await expect(page.getByRole("textbox", { name: /email/i })).toBeVisible();
  await expect(page.getByRole("button", { name: /sign in/i })).toBeVisible();
});

test("sign-in page links to sign-up (no dead end)", async ({ page }) => {
  await page.goto("/sign-in");
  await expect(page.getByRole("link", { name: /sign up|create/i })).toBeVisible();
});
