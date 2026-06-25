# SoloFlow

## Solopreneur Motivation & Momentum — Build Spec

**Document:** SoloFlow — Build Spec  
**Prepared by:** Shashank Malhotra

> **What this product does:** Turn any overwhelming business task into a saved task, one manageable first action, and a **Start for 5 Minutes** option within four seconds. When AI succeeds, it also structures the task. Approved corrections, starts, and history make SoloFlow more useful over time.

---

## Product Purpose

**Turn Solopreneur Isolation Into Motivation.**

SoloFlow should feel like a calm, non-judgmental accountability partner: it helps users unload mental weight, overcome overwhelm, procrastination, perfectionism, low energy, inattention, and fear of piling work, then create visible daily progress through one manageable action at a time. It must never add pressure or become another demanding task manager.

---

# The Three Things That Matter

| # | Outcome | Meaning |
|---|---|---|
| **1** | **4-Second Time to Start** | A saved task and one manageable way to begin appear within four seconds. AI failure never blocks starting. |
| **2** | **Motivation Without Pressure** | Progress feedback creates momentum without guilt, interruption, competition, or aggressive streaks. |
| **3** | **Data That Builds Momentum** | Starts, progress, approved corrections, and history make the workspace more useful for that same user over time. |

> **If these three things work perfectly, the product is done.**
>
> Everything else — auth, data model, AI, API design, and testing — exists only to help an overwhelmed solopreneur begin, make visible progress, and return without shame. Cursor should make every architectural decision with that lens.

---

# 01 — The 4-Second Time to Start

## The Rule

Under normal network and database conditions, the user must receive a saved task and one clear, manageable way to begin within four seconds of pressing **Submit**. AI timeout or failure must never prevent that result. Timer starts on Submit. Typing time excluded.

## How It Works — In Order

| Time | Stage | Behaviour |
|---|---|---|
| **0 → 1 sec** | **UNLOAD** | Accept the task, worry, or promise exactly as entered. Perfect wording is not required. |
| **1 → 2 sec** | **SECURE** | Validate and save immediately. The user no longer has to carry it mentally. |
| **2 → 3 sec** | **SIMPLIFY** | Extraction, category matching, and one small first-action suggestion run in parallel. |
| **3 → 4 sec** | **BEGIN** | Show the saved task, one editable first action, and a **Start for 5 Minutes** option. |

## The Fallback Still Gives the User a Way to Begin

If AI is slow, uncertain, or unavailable, the task still appears in under four seconds with:

- Title = raw input
- Status = To Do
- Category = Inbox
- A visible **Start for 5 Minutes** action
- A visible **Retry organization / create first step** action

> The user never sees a spinner that never resolves. They always get a saved task and a low-pressure way to start.

## What AI Is Allowed to Do

- Clean the title without changing the user's intended action.
- Extract due date, person/client, category, task type, and notes — only if clearly stated.
- Suggest exactly one small, editable first action that is directly supported by the input and can be started immediately.
- Resolve relative dates using the user's timezone and match existing categories only. Default to Inbox if unsure.

## What AI Must Never Do

- Invent a deadline, client, project, requirement, commitment, or note.
- Assign overall priority or decide what matters most without explicit user input.
- Generate a long plan, multiple competing next actions, or present the suggested first action as mandatory.
- Use shame, guilt, urgency, or failure language to force action.
- Block or delay task creation, or return an error instead of a usable task.

## AI Output Schema

```text
{
  title,
  due_at | null,
  person_client | null,
  category_id | null,
  task_type | null,
  notes | null,
  first_action | null,
  starter_minutes: 5,
  confidence,
  first_action_confidence,
  needs_details_fields[]
}
```

## Monitoring

Log every submission:

- `latency_ms`
- AI outcome
- model
- whether a first action was shown
- `time_to_start_ms`

Targets and product metrics:

- p95 result under four seconds
- task-to-start conversion
- median time to start
- same-day progress
- previously stuck tasks resumed

---

# 02 — Motivation Without Pressure

## The Rule

Motivation feedback acknowledges starting, resuming, and making progress only after the task is saved. It must feel like calm support, never pressure. It never blocks the UI, demands a click, compares users, or creates guilt. If it fails silently, the task flow is unaffected.

## Workspace Clarity — Secondary Signal

```text
organized active tasks ÷ all active tasks × 100
```

Done and deleted tasks are excluded. Clarity measures organization, not motivation or personal worth. Show it as a secondary workspace signal. Never frame a decrease as failure.

## What You Show

| Element | Requirement |
|---|---|
| **Today’s Progress** | Primary signal. Show tasks started, small actions completed, and previously stuck tasks resumed — only as positive evidence of movement. |
| **Start or Resume Action** | One clear **Start for 5 Minutes** or **Resume** button. Never require extra planning before the user can act. |
| **Clarity Score** | Secondary signal for workspace organization. Show positive feedback when it improves; no negative feedback when it falls. |
| **State Counts** | Organized / Needs Details / Unsorted — informative, never framed as a backlog failure. |
| **Supportive Toast** | Examples: “You started — that counts.” or “One step moved forward.” Small, dismisses itself, never modal. |
| **Passive Prompt** | Examples: “Continue the step you started” or “One small action is ready.” Never a blocker. |
| **Weekly Reflection** | Compact summary of tasks started, resumed, progressed, and completed. No forced email and no comparison with others. |
| **Milestones** | First Task Started, Returned to a Stuck Task, Five Small Steps Completed, Inbox Cleared. Unlock once, store, never require claiming. |

## What You Never Do

- Block the UI for a reward animation or motivational message.
- Require a click to claim, dismiss, or continue after a milestone.
- Show motivation feedback before the task is confirmed saved.
- Use punitive, guilt-based, overdue, or “you failed” messaging.
- Treat zero progress, a missed day, or a broken streak as failure.
- Use reward-claim buttons, coins, leaderboards, competitive rankings, or aggressive streaks.
- Compare one user’s productivity with another user’s productivity.
- Await motivation or gamification logic in the task API, or make any feature depend on it.

## If Motivation or Gamification Logic Throws an Error

The task and first action were already shown. Progress signals, toasts, milestones, clarity, and reflections update afterward. Nothing visible in the start flow breaks.

---

# 03 — Data That Builds Momentum

## The Rule

Do not collect data for its own sake. Store only what helps the user begin, see progress, return to stuck work, manage tasks, improve reliability, or personalize organization for that same user. Data processing must never delay the four-second result.

## What Is Stored

| Data | Requirement |
|---|---|
| **Original Input** | The exact sentence submitted by the user, preserved so intent is never lost and the task can be reprocessed later. |
| **Structured Task** | User-approved title, category, due date, person/client, task type, notes, execution status, and organization state. |
| **Starting Action** | Suggested first action, user-edited final action, starter duration, whether it was accepted, skipped, or changed, and when it was shown. |
| **Progress Activity** | Task started, five-minute session started/completed, small step completed, task resumed, task completed, and reopened timestamps. |
| **AI Run** | AI result, confidence, first-action confidence, outcome, model, latency, error code, and retry result. |
| **Task History** | Field corrections, category/status changes, first-action edits, retries, completion, reopening, and deletion events. |
| **Preference Signals** | Repeated user-approved corrections and start-action edits stored only for that user to improve future organization and suggestions. |

## How Stored Data Creates More Value

| Value | How It Helps |
|---|---|
| **Easier Starting** | A saved task plus one manageable first action reduces the planning and perfection barrier before work can begin. |
| **Visible Daily Progress** | Starts, resumed tasks, small steps, and completions show that the day moved forward even when the whole task is unfinished. |
| **Better Organization** | Structured fields make tasks searchable, filterable, and manageable by category, deadline, status, state, and client. |
| **Better Personalization** | Repeated approved corrections and edited first actions can improve future matching and suggestions for that user. |
| **Workspace Insights** | Stored data powers Today’s Progress, Workspace Clarity, state counts, weekly reflections, category workload, and completion history. |
| **Better AI Quality** | Compare original input → AI result → user-approved task and first action to identify where extraction or simplification needs improvement. |
| **Future Usefulness** | Raw input can be reprocessed when logic improves, but user-approved task fields and first actions are never silently overwritten. |

## Data Rules

- Store only data used for starting, progress visibility, task management, user-specific personalization, reliability monitoring, or user-requested export.
- Keep every user's data private and isolated with RLS on every user-owned table.
- Use only that user's approved corrections, first-action edits, and explicit behaviour within SoloFlow for personalization. Never use another user's private task data.
- Do not use private task content to train a shared or public AI model without explicit opt-in consent.
- Keep task and progress events append-only: record what changed, when it changed, and whether AI, the user, or the system caused it.
- Allow users to export their data and delete their account/data. Deletion must cascade to tasks, AI runs, task/progress events, focus sessions, milestones, and preference signals.
- Reprocessing may propose improved structure or a better first action, but must require user acceptance before replacing user-approved content.

## If Personalization, History, Progress, or Analytics Logic Fails

The task and start action are already usable. The task API does not await these processes, and the four-second Time to Start remains unaffected.

---

# 04 — Stack

> Implementation only — not the product.

| Area | Technology / Requirement |
|---|---|
| **Frontend** | Next.js App Router + React + TypeScript + Tailwind CSS. |
| **Backend** | Next.js Route Handlers / Server Actions. All AI calls server-side only. |
| **Database** | Supabase Postgres + Auth. RLS on every user-owned table. |
| **AI** | OpenAI Responses API. Strict structured output. Model configurable via env var. |
| **Validation** | Zod schemas shared between API and app code. |
| **Deployment** | Vercel + Supabase. `.env.example` provided. Keys never sent to browser. |
| **Testing** | Vitest + React Testing Library + Playwright for critical flows. |

## Data Model — What Matters

| Table | Required Data / Behaviour |
|---|---|
| **`tasks`** | `raw_input` plus current user-approved `title`, `category_id`, `due_at`, `person_client`, `task_type`, `notes`, `first_action`, `starter_minutes`, `execution_status`, `organization_state`, `ai_confidence`, `started_at`, `completed_at`, timestamps. |
| **`task_ai_runs`** | `task_id`, `input_snapshot`, `output_json`, `confidence`, `first_action_confidence`, `latency_ms`, `outcome`, `model`, `error_code`, `retry_of_run_id`, timestamps. |
| **`task_events`** | `task_id`, `event_type`, `source` (`user` / `AI` / `system`), `before_json`, `after_json`, `created_at`. Append-only task and lifecycle history. |
| **`focus_sessions`** | `task_id`, `planned_minutes`, `started_at`, `ended_at`, `outcome` (`completed` / `stopped`), optional `progress_note`. A stopped session is not a failure. |
| **`user_task_preferences`** | User-scoped approved correction and first-action patterns used to improve future matching. Never shared across users. |
| **`categories`** | User-owned. Inbox seeded and protected from deletion. |
| **`milestones`** | One row per user per milestone key. Never duplicated or claim-gated. |

## State Values

```text
execution_status: to_do | in_progress | done
organization_state: organized | needs_details | unsorted
first_action_state: suggested | accepted | edited | skipped
focus_session_outcome: completed | stopped
```

---

# 05 — Screens

> Only what is needed.

| Screen | Requirement |
|---|---|
| **Auth** | Sign up, sign in, sign out. Protected routes. |
| **Onboarding** | Timezone + optional business name. Skippable. Never block the first task. |
| **Dashboard** | Input asks “What feels heavy right now?” Show one manageable first action, **Start for 5 Minutes**, **Resume**, Today’s Progress, clarity, and recent tasks. |
| **Start Session** | A lightweight five-minute session tied to one task. The user can stop anytime; stopping is recorded neutrally, not as failure. |
| **Task List** | Search and filter by category / status / state / deadline / person or client. Surface resumable and previously stuck tasks without pressure. |
| **Needs Details** | Queue for ambiguous tasks. Editing details must not be required before a basic start action is available. |
| **Task Detail** | Edit all fields and the first action. Start/resume, change status/category, view compact history, retry organization, and soft-delete. |
| **Categories** | Create, rename, delete custom ones. Inbox is permanent. |
| **Data & Privacy** | Export all user-owned data. Delete account and related records. Shared-model consent is off by default. |
| **Settings** | Timezone, profile, motivation feedback preference, and sign out. |

## Every Screen Needs

- Empty state
- Loading state
- Error state
- No dead ends

---

# 06 — Edge Cases Cursor Must Not Guess On

| Edge Case | Required Behaviour |
|---|---|
| **Skipped Onboarding** | Use the browser-detected timezone and allow the first task immediately. The user can change timezone later in Settings. |
| **AI Cannot Produce a Safe First Action** | Show the saved Inbox task with **Start for 5 Minutes** and **Retry / Create First Step**. Never invent missing requirements. |
| **Category Deleted** | Move all active tasks from that category to Inbox. Do not delete the tasks. |
| **User Stops a Focus Session** | Save any elapsed time or note neutrally. Do not show failure, broken-streak, or guilt messaging. |
| **No Progress Today** | Show the normal start interface. Never display a red zero, loss, broken streak, or negative comparison. |
| **AI Reprocessing Improves a Task** | Show proposed task and first-action changes. Never silently overwrite user-approved content. |
| **User Correction Conflicts With a Preference** | The current explicit correction always wins. Update the user-specific preference signal afterward. |
| **Account or Data Deletion** | Cascade-delete tasks, AI runs, task/progress events, focus sessions, milestones, and user preference signals. |

---

# 07 — Definition of Done

## Ship When All Three of These Are True

1. Within four seconds, the user receives a saved task, one editable first action, and a way to begin. AI timeout or uncertainty still returns a usable Inbox task with **Start for 5 Minutes** and **Retry**.
2. Starting, resuming, and small progress are reinforced without blocking, guilt, comparison, forced streaks, or pressure. Workspace Clarity remains secondary to visible movement.
3. Raw input, AI results, approved task/first-action corrections, starts, sessions, and lifecycle history are stored safely; they power progress visibility, search, user-specific improvement, export, and deletion.

## Completion Checklist

- [ ] Slow, uncertain, or failed AI still produces a saved task and a usable start path on screen in under four seconds.
- [ ] Successful AI shows exactly one manageable, editable first action derived from the user’s input.
- [ ] The user can start a five-minute session without completing onboarding, categorization, or extra planning.
- [ ] Stopping a session, missing a day, or making no progress never triggers guilt, punishment, or broken-streak messaging.
- [ ] Motivation and gamification logic is never awaited by the task API. Failure has no impact on the start flow.
- [ ] No reward claims, coins, competitive leaderboards, blocking rewards, productivity comparisons, or aggressive streak pressure.
- [ ] Today’s Progress accurately reflects starts, resumed tasks, small steps, sessions, and completions.
- [ ] Raw input is preserved; AI runs, first-action suggestions/edits, corrections, retries, starts, status changes, completion, and reopening are traceable.
- [ ] User-specific personalization uses only that user’s approved corrections and first-action edits and never delays task creation.
- [ ] Export and deletion work. Account deletion cascades through all related user-owned records.
- [ ] Private task data is not used for shared/public model training without explicit opt-in consent.
- [ ] Skipped onboarding uses browser-detected timezone. Deleted categories move tasks to Inbox.
- [ ] RLS enabled. Users can only see their own data.
- [ ] No mock data in production. No non-functional buttons. No console errors.
- [ ] Responsive on mobile and desktop. Basic keyboard accessibility.
- [ ] Deployable to Vercel + Supabase from README without code changes.

---

# Client Approval

This spec defines the three outcomes that matter: four-second Time to Start, motivation without pressure, and stored data that builds momentum without compromising privacy. Any addition is a separate scope change.

| Approval Field | Details |
|---|---|
| **Approved by** |  |
| **Date** |  |
| **Comments** |  |

---

## Prepared By

**Shashank Malhotra**  
+91 9115513782 · malhotrazmr@gmail.com · Upwork: upwork.com/freelancers/shashankmalhotra

---

**Original document footer:** +91 9115513782 · malhotrazmr@gmail.com · Page [automatic page number]
