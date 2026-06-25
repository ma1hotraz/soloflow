# SoloFlow

SoloFlow is a focused micro-SaaS for overwhelmed solopreneurs. It preserves a raw task immediately, offers one safe first action when AI is confident, provides a low-pressure five-minute start path, and makes starts, resumptions, small steps, and completions visible without guilt or competitive mechanics.

## Approved stack

- Next.js App Router, React, TypeScript, Tailwind CSS
- Next.js Route Handlers
- Supabase Postgres and Auth
- Row Level Security on every user-owned table
- OpenAI Responses API with strict structured output
- Zod shared validation
- Vitest, React Testing Library, and Playwright
- Vercel + Supabase deployment

## Local setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy the environment template and add real values:

   ```bash
   cp .env.example .env.local
   ```

3. Apply all migrations. Either run every SQL file in `supabase/migrations` in filename order through Supabase SQL Editor, or use:

   ```bash
   npm run db:migrate
   ```

4. Start the app:

   ```bash
   npm run dev
   ```

## Four-second Time to Start

`POST /api/tasks` performs only authenticated validation, Inbox lookup, and immediate persistence. It returns the fallback task without waiting for AI, task history, analytics, milestones, or personalization. Next.js `after()` then records the creation event and runs the initial OpenAI organization with a hard timeout of at most three seconds. The task page polls briefly for that result and stops polling after three seconds, so slow, failed, uncertain, or unavailable AI always leaves a usable Inbox task with **Start for 5 Minutes**, **Create a First Step**, and **Retry organization**.

AI reprocessing never silently replaces user-approved content. A retry creates a stored proposal and returns a run ID. The UI shows every proposed field change, including cleared values, and the user must explicitly accept that run before its values are applied.

## Data and privacy

- Raw input is preserved.
- Task events and AI runs are append-only to normal authenticated clients.
- First-action edits and approved corrections create user-scoped preference signals.
- Only the same user's preference signals are supplied to future organization calls.
- Shared/public model training consent defaults to off. SoloFlow contains no shared-training pipeline.
- JSON export includes profiles, categories, tasks, AI runs, events, focus sessions, milestones, and preference signals.
- Deleting the auth account cascade-deletes all related data.
- Database triggers prevent cross-user category/task references and protect Inbox identity.

## Focus sessions

Completing a five-minute session records a **small step completed** event; it does not complete the entire task. The end-of-session choices are:

- Made progress
- Continue
- Stop for now

Task completion remains a separate explicit action.

## Tests

```bash
npm run typecheck
npm run test
npm run test:e2e
npm run build
```

Live Supabase integration and authenticated Playwright tests skip when credentials are absent. Configure the `.env.example` variables to run them fully. Install Playwright Chromium once with:

```bash
npx playwright install chromium
```

## Vercel deployment

1. Create a Supabase project and apply `0001_init.sql`, then `0002_spec5_compliance.sql`.
2. Import this repository into Vercel.
3. Add all values from `.env.example` in Vercel project settings.
4. In Supabase Authentication URL Configuration, add:

   ```text
   https://YOUR-APP.vercel.app/auth/callback
   ```

5. Deploy. No source-code changes are required.

## Compliance evidence

See `SPEC_COMPLIANCE.md` for the requirement-by-requirement implementation and test map.
